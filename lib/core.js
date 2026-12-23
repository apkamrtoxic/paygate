'use strict';
const crypto = require('crypto');
const R = require('./redis');
const { parseSms, last10 } = require('./sms');
const ENV = process.env;
let B7 = null; // batch7 helpers (locks/CAS/SSRF/crypto/queues), set below
const SECRET = () => { if (ENV.SESSION_SECRET) return ENV.SESSION_SECRET; if (ENV.LOCAL_TEST === '1') return 'local-test-only-secret'; const e = new Error('SESSION_SECRET is not set on the server. Set it in Vercel Environment Variables, then redeploy.'); e.http = 503; e.code = 'SESSION_SECRET_MISSING'; e.bn = 'সার্ভারে SESSION_SECRET সেট করা হয়নি। Vercel Environment Variables-এ বসিয়ে আবার deploy করুন।'; throw e; };
const DEFAULT_SITE_NAME = 'Kryo Pay';
const VERSION = 'v14'; // প্রতি delivered change-এ bump: v1, v2, v3... (Aparna rule 2026-12-23)
const cleanSiteName = v => { const s = String(v || '').trim(); return (!s || /^mypay$/i.test(s)) ? DEFAULT_SITE_NAME : s; };
const SITE = () => cleanSiteName(ENV.SITE_NAME);
// --- গ্লোবাল সেটিংস (অ্যাডমিন প্যানেল থেকে বদলানো যায়) ---
const GLOBAL_DEF = { siteName:'', supportWhatsapp:'8801830420737', supportTelegram:'joy_gobinda_roy', supportEmail:'', banglaQr:'', maintenance:'', registrationOpen:'1', trialDays:'3', priceStarter:'499', pricePro:'999', priceBusiness:'1499', announcement:'', announcementEn:'', referralDays:'3', suspiciousAmount:'50000', contentHomeTitle:'', contentHomeTitleBn:'', contentHomeSub:'', contentHomeSubBn:'', contentFaq:'', contentPricingNote:'', contentPricingNoteBn:'', limitTrialStores:'1', limitTrialDevices:'1', limitTrialTx:'25', limitStarterStores:'1', limitStarterDevices:'1', limitStarterTx:'100', limitProStores:'5', limitProDevices:'5', limitProTx:'0', limitBusinessStores:'0', limitBusinessDevices:'0', limitBusinessTx:'0', statsMerchants:'', statsProcessed:'', methodsV2:'', methodsV3:'', methodsV4:'', cryptoRate:'120', usdRate:'120', coinRates:'{}', tutorialVideos:'[]', affiliateTerms:'', affiliateTermsBn:'', addFundTutorialUrl:'', referralCommissionL1:'10', referralCommissionL2:'5', referralCommissionL3:'3', referralCommissionL4:'2', featureFlags:'{}', announcementStart:'', announcementEnd:'', maintenanceStart:'', maintenanceEnd:'', fraudRules:'{}', autoBackupDays:'0', lastAutoBackup:'' , recvLimitPersonalDay:'50000', recvLimitPersonalMonth:'300000', recvLimitMerchantDay:'500000', recvLimitMerchantMonth:'5000000', recvLimitAgentDay:'300000', recvLimitAgentMonth:'3000000', recvLimitBanglaQRDay:'500000', recvLimitBanglaQRMonth:'5000000', invTplTrial:'2', invTplStarter:'5', invTplPro:'10', invTplBusiness:'10' };
async function getGlobal(){ const g = await R.hgetall('global:settings') || {}; return { ...GLOBAL_DEF, ...g }; }
const siteName = g => cleanSiteName((g && g.siteName) || ENV.SITE_NAME);
// --- ফিচার ফ্ল্যাগ / শিডিউল / ফ্রড রুল (অ্যাডমিন প্যানেল) ---
const FLAG_DEF = { estore:true, crypto:true, referral:true, coupons:true, tickets:true, tutorials:true, demo:true, registration:true };
const featureFlags = g => { const raw = parseJ(g && g.featureFlags, {}); const out = {}; for (const k of Object.keys(FLAG_DEF)) out[k] = raw[k] === undefined ? FLAG_DEF[k] : !!raw[k]; return out; };
const inWindow = (start, end, now) => { const a = Number(start) || 0, b = Number(end) || 0; if (!a && !b) return true; if (a && now < a) return false; if (b && now > b) return false; return true; };
const announcementLive = g => inWindow(g.announcementStart, g.announcementEnd, Date.now());
const maintenanceLive = g => g.maintenance === '1' || !!( ((g.maintenanceStart || g.maintenanceEnd) && inWindow(g.maintenanceStart, g.maintenanceEnd, Date.now()) && !!(g.maintenanceStart && g.maintenanceEnd)));
const FRAUD_DEF = { largeAmount:0, velocityCount:0, velocityWindowMin:60, blockedSenders:'', maxAmount:0 };
const fraudRules = g => { const raw = parseJ(g && g.fraudRules, {}); return { largeAmount:Math.max(0,Number(raw.largeAmount)||Number(g&&g.suspiciousAmount)||50000), velocityCount:Math.max(0,Math.floor(Number(raw.velocityCount)||0)), velocityWindowMin:Math.min(1440,Math.max(1,Number(raw.velocityWindowMin)||60)), blockedSenders:String(raw.blockedSenders||'').slice(0,2000), maxAmount:Math.max(0,Number(raw.maxAmount)||0) }; };
const planPrices = g => ({ starter:Number(g.priceStarter)||499, pro:Number(g.pricePro)||999, business:Number(g.priceBusiness)||1499 });
// প্ল্যান সীমা (অ্যাডমিন সেটিংস থেকে; 0 = সীমাহীন/unlimited)
const LIMIT_DEF = { trial:{stores:1,devices:1,tx:25}, starter:{stores:1,devices:1,tx:100}, pro:{stores:5,devices:5,tx:0}, business:{stores:0,devices:0,tx:0} };
function planLimits(g){ g=g||{}; const out={};
  for(const plan of Object.keys(LIMIT_DEF)){ const cap=plan[0].toUpperCase()+plan.slice(1); out[plan]={};
    for(const f of ['stores','devices','tx']){ const key='limit'+cap+f[0].toUpperCase()+f.slice(1); const raw=g[key];
      let v=(raw===undefined||raw===null||raw==='')?LIMIT_DEF[plan][f]:Number(raw);
      if(!isFinite(v)||v<0) v=LIMIT_DEF[plan][f];
      out[plan][f]=Math.floor(v); }
    out[plan].links=out[plan].tx; }
  return out; }
const PROCESSOR_KEYS = ['nowpayments','oxapay','cryptomus','coinpayments'];
const BANK_METHODS = [['bank_islami','Islami Bank'],['bank_ab','AB Bank'],['bank_city','City Bank'],['bank_sonali','Sonali Bank'],['bank_dbbl','DBBL'],['bank_basic','Basic Bank'],['bank_ebl','EBL'],['bank_brac','BRAC Bank'],['bank_asia','Bank Asia'],['bank_agrani','Agrani Bank'],['bank_jamuna','Jamuna Bank'],['bank_ific','IFIC Bank']];
const BANK_KEYS = BANK_METHODS.map(x=>x[0]);
const QR_KEYS = ['banglaqr','banglamultiqr','tallykhataqr'];
const CRYPTO_KEYS = ['binance','bybit','payeer','cryptocoin',...PROCESSOR_KEYS];
const isBankKey = k => k==='bank'||k==='npsb'||BANK_KEYS.includes(k);
const isProcessorKey = k => PROCESSOR_KEYS.includes(k);
const referralRates = g => [1,2,3,4].map(i=>Math.max(0,Math.min(100,Number((g||{})['referralCommissionL'+i] ?? [10,5,3,2][i-1])||0)));
const COINS=[['USDT','Tether USD',['TRC20','BEP20','ERC20','Polygon','Solana'],6],['BTC','Bitcoin',['Bitcoin','Lightning','BEP20'],8],['ETH','Ethereum',['ERC20','BEP20','Arbitrum','Polygon'],8],['BNB','BNB',['BEP20','BEP2'],8],['TRX','TRON',['TRC20'],6],['LTC','Litecoin',['Litecoin'],8],['DOGE','Dogecoin',['Dogecoin'],8],['XRP','XRP',['XRP Ledger'],6],['SOL','Solana',['Solana'],9],['TON','Toncoin',['TON'],9],['NEAR','NEAR Protocol',['NEAR'],8],['AVAX','Avalanche',['Avalanche C-Chain','BEP20'],8],['ADA','Cardano',['Cardano'],6],['DOT','Polkadot',['Polkadot'],8]];
const COIN_MAP=Object.fromEntries(COINS.map(c=>[c[0],{symbol:c[0],name:c[1],networks:c[2],decimals:c[3]}]));
function sanitizeCryptoCoins(src){ const out={}; src=(src&&typeof src==='object')?src:{};
  for(const c of COINS){ const x=src[c[0]]||src[c[0].toLowerCase()]||{}; const address=String(x.address||'').trim().slice(0,160);
    if(address&&!/^[A-Za-z0-9._:\-]{6,160}$/.test(address)) fail(422,c[0]+' address format is not valid',c[0]+' ঠিকানার ফরম্যাট সঠিক নয়');
    const network=c[2].includes(x.network)?x.network:c[2][0]; const rate=Math.max(0,Number(x.rate)||0);
    if(rate>1e12) fail(422,c[0]+' rate is too large',c[0]+' রেট খুব বেশি');
    out[c[0]]={address,network,rate,enabled:x.enabled===false?false:true}; }
  return out; }
function coinList(us,g){ const mine=sanitizeCryptoCoins(parseJ(us&&us.cryptoCoins,{})); const admin=parseJ(g&&g.coinRates,{});
  return COINS.map(c=>{ const x=mine[c[0]]||{}; const rate=Number(x.rate)||Number(admin[c[0]])||(c[0]==='USDT'?(Number(us&&us.cryptoRate)||Number(g&&g.cryptoRate)||120):0);
    return {symbol:c[0],name:c[1],networks:c[2],decimals:c[3],address:validCryptoDest(x.address),network:x.network||c[2][0],rate,rateSource:Number(x.rate)?'merchant':Number(admin[c[0]])?'admin':(c[0]==='USDT'?'usd':'none'),configured:!!validCryptoDest(x.address)&&x.enabled!==false}; }); }
function accountStrength(us,extra){ extra=extra||{}; const wallets=parseJ(us&&us.wallets,{}); const hasWallet=Object.values(wallets).some(w=>w&&(w.number||w.uid||w.address||w.trc20||w.bep20))||coinList(us,{}).some(c=>c.configured);
  const items=[['businessName',!!(us&&us.businessName),10],['phone',!!(us&&us.phone),10],['supportWhatsapp',!!(us&&us.supportWhatsapp),20],['supportContact',!!(us&&(us.supportContact||us.supportEmail)),20],['wallet',hasWallet,20],['smsSender',smsSendersOf(us).length>0,10],['logo',!!(us&&us.logo),5],['webhookOrTelegram',!!(us&&(us.webhookUrl||us.telegramChatId)),5]];
  const missing=items.filter(x=>!x[1]).map(x=>x[0]); const percent=items.reduce((a,x)=>a+(x[1]?x[2]:0),0);
  return {percent,accountStrength:percent,missing,required:['supportWhatsapp','supportContact'],supportComplete:!!(us&&us.supportWhatsapp&&(us.supportContact||us.supportEmail)),complete:percent===100}; }
const tutorialList=g=>{ const raw=parseJ(g&&g.tutorialVideos,[]); const arr=Array.isArray(raw)?raw:[];
  return arr.filter(x=>x&&/^https?:\/\//i.test(String(x.url||''))).slice(0,50).map(x=>({title:String(x.title||'Tutorial').slice(0,120),titleBn:String(x.titleBn||x.title||'টিউটোরিয়াল').slice(0,120),url:String(x.url).slice(0,500),category:String(x.category||'general').slice(0,60)})); };
const usdRateOf=g=>{ const v=Number(g&&g.usdRate)||120; return v>0&&v<=10000?v:120; };
const isCryptoKey = k => CRYPTO_KEYS.includes(String(k||'').toLowerCase());
const methodKind = (key,type) => isCryptoKey(key)?'crypto':isBankKey(key)?'bank':(QR_KEYS.includes(key)||normalizeType(type)==='Bangla QR')?'qr':'mfs';
const CRYPTO_RISK_EN = 'Crypto transfers cannot be reversed. Double-check the UID/address and network before sending; the merchant confirms the final rate/amount.';
const CRYPTO_RISK_BN = 'ক্রিপ্টো ট্রান্সফার ফেরত আনা যায় না। পাঠানোর আগে UID/ঠিকানা ও নেটওয়ার্ক ভালো করে মিলিয়ে নিন; চূড়ান্ত রেট/পরিমাণ মার্চেন্ট নিশ্চিত করবেন।';
const METHOD_TYPES = ['Personal','Merchant','Agent','Bangla QR'];
function normalizeType(v){ const k=String(v||'').toLowerCase().replace(/[^a-z]/g,'');
  if(['merchant','payment','merchantpayment'].includes(k)) return 'Merchant';
  if(['agent','cashin','agentcashin'].includes(k)) return 'Agent';
  if(['banglaqr','qr','qrcode','bangla'].includes(k)) return 'Bangla QR';
  return 'Personal'; }
const csvCell = v => { let s = String(v==null?'':v); if (/^[=+@\t\r-]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g,'""') + '"'; };
const toCsv = rows => rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
async function pushNotif(uid,type,title,titleBn,body){ try{ const u0=await R.hgetall('user:'+uid); const prefs=parseJ(u0&&u0.notifPrefs,{}); if(prefs[type]===false) return; const n={id:rand(4),type,title,titleBn,body:String(body||''),at:Date.now(),read:''}; await R.lpush('notif:'+uid, JSON.stringify(n)); await R.ltrim('notif:'+uid,0,49);}catch{} }
async function pushActivity(type, detail, uid){ try{ const ev=JSON.stringify({id:rand(4),type,detail:String(detail||'').slice(0,200),uid:uid||'',at:Date.now()}); await R.lpush('admin:activity', ev); await R.ltrim('admin:activity',0,99); if(uid){ await R.lpush('user:'+uid+':activity', ev); await R.ltrim('user:'+uid+':activity',0,99); } }catch{} }
async function userActivity(uid, n){ return (await R.lrange('user:'+uid+':activity',0,(n||30)-1)).map(x=>parseJ(x,null)).filter(Boolean); }
async function pushSuspicious(type, detail, ref, uid, amount){ try{ await R.lpush('admin:suspicious', JSON.stringify({id:rand(4),type,detail:String(detail||'').slice(0,250),ref:ref||'',uid:uid||'',amount:Number(amount)||0,at:Date.now()})); await R.ltrim('admin:suspicious',0,99);}catch{} }
const money = v => Math.round(Number(v)*100)/100;
function sanitizeWallets(src){
  const w={}; src=(src&&typeof src==='object')?src:{};
  for(const k of WALLET_KEYS){ const x=src[k]||{};
    const extra={network:String(x.network||'').trim().slice(0,80),asset:String(x.asset||'').trim().slice(0,30),note:String(x.note||'').trim().slice(0,200),feePercent:Math.min(50,Math.max(0,Number(x.feePercent)||0)),feeFlat:Math.min(100000,Math.max(0,Number(x.feeFlat)||0)),feeType:x.feeType==='flat'?'flat':'percent',feeBearer:x.feeBearer==='merchant'?'merchant':'customer',verifyMode:['trx','sender','unique'].includes(x.verifyMode)?x.verifyMode:'',design:/^d([1-9]|10)$/.test(x.design||'')?x.design:'',limitDay:Math.max(0,Number(x.limitDay)||0),limitMonth:Math.max(0,Number(x.limitMonth)||0)};
    if(k==='cryptocoin'){ w[k]={number:'',uid:'',address:'',type:'Personal',enabled:x.enabled===false?false:true,...extra}; continue; }
    if(k==='upi'||k==='grm'){ const ids=splitNumbers((x.numbers&&x.numbers.length)?x.numbers:(x.number||x.uid||x.address||''));
      for(const id of ids) if(!/^[A-Za-z0-9._@\-]{3,80}$/.test(id)) fail(422,k+' ID format is not valid: '+id,k+' ID ফরম্যাট সঠিক নয়: '+id);
      w[k]={number:ids[0]||'',numbers:ids,type:normalizeType(x.type),enabled:x.enabled===false?false:true,...extra}; continue; }
    if(isCryptoKey(k)){ // UID/ঠিকানা: ফোন নম্বরের নিয়ম নয়
      const uid=String(x.uid||x.number||x.address||'').trim().replace(/[^A-Za-z0-9._\-]/g,'').slice(0,80); const address=String(x.address||x.uid||x.number||'').trim().slice(0,160);
      const trc20=String(x.trc20||'').trim(); const bep20=String(x.bep20||'').trim();
      if(trc20&&!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(trc20)) fail(422,k+' TRC20 address format is not valid (starts with T, 34 characters)',k+' TRC20 ঠিকানার ফরম্যাট সঠিক নয় (T দিয়ে শুরু, ৩৪ অক্ষর)');
      if(bep20&&!/^0x[0-9a-fA-F]{40}$/.test(bep20)) fail(422,k+' BEP20 address format is not valid (0x + 40 hex characters)',k+' BEP20 ঠিকানার ফরম্যাট সঠিক নয় (0x + ৪০ hex অক্ষর)');
      if(uid&&!/^[A-Za-z0-9._-]{4,80}$/.test(uid)) fail(422,k+' UID format is not valid',k+' UID ফরম্যাট সঠিক নয়');
      const rate=Math.min(1000,Math.max(0,Number(x.rate)||0));
      w[k]={number:uid,uid,address,apiKeyHash:String(x.apiKeyHash||''),apiKeyLast4:String(x.apiKeyLast4||'').slice(-4),...(x.apiKey?{apiKeyHash:sha(String(x.apiKey)),apiKeyLast4:String(x.apiKey).slice(-4)}:{}),trc20,bep20,rate,type:'Personal',enabled:x.enabled===false?false:true,...extra}; continue;
    }
    const tp=isBankKey(k)?'Personal':QR_KEYS.includes(k)?'Bangla QR':normalizeType(x.type);
    const rawNums=splitNumbers((x.numbers&&x.numbers.length)?x.numbers:(x.accountNumber||x.number||''));
    const nums=rawNums.map(n=>String(n).replace(/[^0-9+\- ]/g,'').trim().slice(0,40)).filter(Boolean);
    const min=isBankKey(k)||k==='tallypay'?6:10;
    if(tp!=='Bangla QR') for(const num of nums) if(num.replace(/\D/g,'').length<min) fail(422,k+' number looks too short: '+num,k+' নম্বরটি ছোট মনে হচ্ছে: '+num);
    w[k]={number:tp==='Bangla QR'?'':(nums[0]||''),numbers:tp==='Bangla QR'?[]:nums,type:tp,enabled:x.enabled===false?false:true,...extra};
    if(isBankKey(k)){ w[k].bankName=String(x.bankName||(BANK_METHODS.find(b=>b[0]===k)||[])[1]||(k==='npsb'?'NPSB':'')).trim().slice(0,80); w[k].branch=String(x.branch||'').trim().slice(0,80); w[k].accountName=String(x.accountName||'').trim().slice(0,80); w[k].accountNumber=w[k].number; }
  }
  return w;
}

// --- প্রতি নম্বরে আলাদা রিসিভ লিমিট ও রোটেশন ---
// Personal: Bangladesh Bank MFS সীমা দিনে ৫০,০০০ / মাসে ৩,০০,০০০। Merchant/Agent/Bangla QR-এ
// কেন্দ্রীয় ব্যাংকের নির্দিষ্ট ক্যাপ নেই (প্রোভাইডার অনুযায়ী বদলায়), তাই বেশি ডিফল্ট — অ্যাডমিন/ইউজার বদলাতে পারবেন।
const splitNumbers = v => { const arr = Array.isArray(v) ? v : String(v || '').split(/[,;\n]+/); const out = [];
  for (const x of arr) { const t = String(x || '').trim(); if (t && !out.includes(t)) out.push(t); } return out.slice(0, 10); };
const numbersOf = w => w ? splitNumbers((w.numbers && w.numbers.length) ? w.numbers : w.number) : [];
const RECV_DEF = { Personal:[50000,300000], Merchant:[500000,5000000], Agent:[300000,3000000], 'Bangla QR':[500000,5000000] };
function recvLimits(g, type, w){ const tp = normalizeType(type); const d = RECV_DEF[tp] || RECV_DEF.Personal;
  const key = tp.replace(/[^A-Za-z]/g, ''); const gd = g ? Number(g['recvLimit'+key+'Day']) : NaN, gm = g ? Number(g['recvLimit'+key+'Month']) : NaN;
  let day = isFinite(gd) && gd >= 0 ? gd : d[0], month = isFinite(gm) && gm >= 0 ? gm : d[1];
  if (w && Number(w.limitDay) > 0) day = Number(w.limitDay);
  if (w && Number(w.limitMonth) > 0) month = Number(w.limitMonth);
  return { day, month }; }
const recvLimitsAll = g => Object.fromEntries(Object.keys(RECV_DEF).map(tp => [tp, recvLimits(g, tp, null)]));
async function recvUsage(uid){ // নম্বর বদলালে হিসাব আলাদা: receiverNumber অনুযায়ী যোগ হয়
  const refs = await R.zrevrange('user:' + uid + ':payments', 0, 1999);
  const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
  const dayStart = new Date(); dayStart.setHours(0,0,0,0);
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0,0,0,0);
  const out = {};
  for (const p of pays){ if (!p.method || !p.receiverNumber) continue;
    const reserved = p.status === 'verifying' || (p.status === 'created' && Date.now() <= Number(p.expiresAt || (Number(p.created) + 15*60000)));
    if (p.status !== 'paid' && !reserved) continue;
    const at = Number(p.paidAt || p.created || 0); if (at < monthStart.getTime()) continue;
    const amt = Number(p.payAmount || p.amount || 0); const k = p.method + '|' + p.receiverNumber;
    const u = out[k] = out[k] || { day:0, month:0, dayCount:0, monthCount:0 };
    u.month += amt; u.monthCount++; if (at >= dayStart.getTime()){ u.day += amt; u.dayCount++; } }
  return out; }
function numberUsage(usage, method, numbers, limits, amount){ amount = Number(amount) || 0;
  return numbers.map(n => { const u = usage[method + '|' + n] || { day:0, month:0, dayCount:0, monthCount:0 };
    const eligible = (!limits.day || u.day + amount <= limits.day) && (!limits.month || u.month + amount <= limits.month);
    return { number:n, dayUsed:money(u.day), monthUsed:money(u.month), dayCount:u.dayCount||0, monthCount:u.monthCount||0,
      limitDay:limits.day, limitMonth:limits.month,
      dayLeft:limits.day ? money(Math.max(0, limits.day - u.day)) : 0,
      monthLeft:limits.month ? money(Math.max(0, limits.month - u.month)) : 0,
      dayPercent:limits.day ? Math.min(100, Math.round(u.day / limits.day * 100)) : 0,
      monthPercent:limits.month ? Math.min(100, Math.round(u.month / limits.month * 100)) : 0,
      eligible, atLimit:!eligible }; }); }
const pickNumber = list => { const el = (list || []).filter(x => x.eligible); if (!el.length) return '';
  return el.slice().sort((a,b) => ((a.limitDay ? a.dayUsed/a.limitDay : 0) - (b.limitDay ? b.dayUsed/b.limitDay : 0)) || (a.dayUsed - b.dayUsed))[0].number; };
// লিমিট পূর্ণ হলে মাধ্যম লুকানো হবে না — মার্চেন্টকে মনে করিয়ে দেওয়া হবে (popup + নোটিফিকেশন + Telegram)
const limitPctOf = n => Math.max(n.dayPercent||0, n.monthPercent||0);
const limitLevelOf = pct => pct>=100?'full':pct>=80?'near':'ok';
function limitAlertsFrom(methods){ const out=[];
  for(const m of (methods||[])) for(const n of (m.numbers||[])){ const pct=limitPctOf(n); const level=limitLevelOf(pct);
    if(level!=='ok') out.push({key:m.key,name:m.name,mtype:m.mtype,number:n.number,pct,level,
      dayUsed:n.dayUsed,monthUsed:n.monthUsed,limitDay:n.limitDay,limitMonth:n.limitMonth,
      title:(level==='full'?'Receive limit full: ':'Receive limit near full: ')+m.name+' '+n.number+' ('+pct+'%)',
      titleBn:(level==='full'?'রিসিভ লিমিট পূর্ণ: ':'রিসিভ লিমিট প্রায় পূর্ণ: ')+m.name+' '+n.number+' ('+pct+'%)'}); }
  return out; }
async function notifyLimitAlerts(uid){ try{
  const alerts=limitAlertsFrom(await merchantMethods(uid,'',0)); if(!alerts.length) return alerts;
  const us=await R.hgetall('user:'+uid)||{}; const seen=parseJ(us.limitAlertSeen,{});
  const now=new Date(); const period=now.getFullYear()+'-'+(now.getMonth()+1)+'-'+now.getDate();
  let changed=false;
  for(const a of alerts){ const k=a.key+'|'+a.number+'|'+a.level+'|'+period; if(seen[k]) continue; seen[k]=Date.now(); changed=true;
    await pushNotif(uid,'limit',a.title,a.titleBn,'Today ৳'+a.dayUsed+(a.limitDay?' / ৳'+a.limitDay:'')+' · Month ৳'+a.monthUsed+(a.limitMonth?' / ৳'+a.limitMonth:'')+'. Method stays visible at checkout with a warning — add another number or use Merchant/Agent for a higher limit.');
    await sendTelegram(uid,(a.level==='full'?'Receive limit FULL':'Receive limit near full')+'\n'+a.name+' '+a.number+' ('+a.pct+'%)\nToday ৳'+a.dayUsed+(a.limitDay?' / ৳'+a.limitDay:'')+' · Month ৳'+a.monthUsed+(a.limitMonth?' / ৳'+a.limitMonth:'')+'\nMethod is NOT hidden; customers see a warning. Add another number (comma) or switch to Merchant/Agent.'); }
  if(changed) await R.hset('user:'+uid,{limitAlertSeen:JSON.stringify(seen)});
  return alerts; }catch{ return []; } }

async function ensureRefCode(uid, us){
  us=us||await R.hgetall('user:'+uid)||{};
  if(us.refCode){ await R.set('refcode:'+us.refCode, String(uid)); return us.refCode; }
  for(let i=0;i<20;i++){ const code=rand(4).toUpperCase(); if((await R.set('refcode:'+code,String(uid),'NX'))!==null){ await R.hset('user:'+uid,{refCode:code}); return code; } }
  const code=rand(6).toUpperCase(); await R.set('refcode:'+code,String(uid)); await R.hset('user:'+uid,{refCode:code}); return code;
}
async function applyReferral(newId, codeIn, g, ctx){ ctx=ctx||{};
  const own=await ensureRefCode(newId);
  const code=String(codeIn||'').trim().toUpperCase(); if(!code||code===own) return own;
  const refUid=await R.get('refcode:'+code); if(!refUid||String(refUid)===String(newId)) return own;
  const referrer=await R.hgetall('user:'+refUid); if(!referrer) return own;
  // anti-farming: same device fingerprint or same phone as referrer => no bonus
  const me0=await R.hgetall('user:'+newId)||{};
  if (ctx.fp && referrer.fpHash && ctx.fp===referrer.fpHash) { await pushSuspicious('referral-self-device','Referral blocked: same device as referrer', '', newId, 0); return own; }
  if (me0.phone && referrer.phone && String(me0.phone).replace(/\D/g,'').slice(-10)===String(referrer.phone).replace(/\D/g,'').slice(-10)) { await pushSuspicious('referral-self-phone','Referral blocked: same phone as referrer', '', newId, 0); return own; }
  if (ctx.ip) { const day=new Date().toISOString().slice(0,10); const n=await R.incr('refip:'+sha(ctx.ip)+':'+day); if(n===1) await R.expire('refip:'+sha(ctx.ip)+':'+day,86400);
    if (n>3) { await pushSuspicious('referral-ip-farm','Referral blocked: >3 signups/day from one IP', '', newId, 0); return own; } }
  const days=Math.max(0,Number(g&&g.referralDays)||3); if(!days) return own;
  const me=await R.hgetall('user:'+newId)||{};
  await R.hset('user:'+newId,{referredBy:String(refUid),referralApplied:'1',referralDaysEarned:Number(me.referralDaysEarned||0)+days,trialEnds:Math.max(Date.now(),Number(me.trialEnds||0))+days*864e5});
  await R.hset('user:'+refUid,{referralCount:Number(referrer.referralCount||0)+1,referralDaysEarned:Number(referrer.referralDaysEarned||0)+days,trialEnds:Math.max(Date.now(),Number(referrer.trialEnds||0))+days*864e5});
  await pushNotif(refUid,'referral','Referral bonus: +'+days+' trial day(s)','রেফারেল বোনাস: +'+days+' দিন ট্রায়াল','');
  await pushActivity('referral','user '+newId+' via '+code,newId);
  return own;
}
async function referralTree(uid, us){
  const ids=await R.smembers('users:all'); const all=(await R.hgetallMany(ids.map(i=>'user:'+i))).filter(Boolean);
  const byRef={}; for(const u of all) if(u.referredBy) (byRef[String(u.referredBy)]=byRef[String(u.referredBy)]||[]).push(u);
  const node=(u,level)=>({id:String(u.id),name:u.businessName||u.name||'',email:u.email||'',level,plan:u.plan||'trial',referrals:(byRef[String(u.id)]||[]).length,daysEarned:Number(u.referralDaysEarned||0),earnings:Number(u.referralEarnings||0),children:level>=4?[]:(byRef[String(u.id)]||[]).map(c=>node(c,level+1))});
  const byLevel=parseJ(us&&us.referralEarningsByLevel,{});
  const levels=[1,2,3,4].map(level=>({level,count:0,earnings:Number(byLevel[level]||byLevel[String(level)]||0)}));
  const walk=(id,level)=>{ if(level>4) return; for(const c of byRef[String(id)]||[]){ levels[level-1].count++; walk(c.id,level+1); } };
  walk(uid,1);
  return {tree:(byRef[String(uid)]||[]).map(c=>node(c,1)),levels};
}
async function creditReferralCommission(buyerUid, amount, plan){
  const g=await getGlobal(); const rates=referralRates(g); const out=[];
  let cur=await R.hgetall('user:'+buyerUid)||{};
  for(let level=1;level<=4;level++){ const upId=cur.referredBy; if(!upId) break;
    const up=await R.hgetall('user:'+upId); if(!up) break;
    const commission=money(amount*rates[level-1]/100);
    if(commission>0){ const byLevel=parseJ(up.referralEarningsByLevel,{}); byLevel[level]=money(Number(byLevel[level]||0)+commission);
      await R.hset('user:'+upId,{referralEarnings:money(Number(up.referralEarnings||0)+commission),referralEarningsByLevel:JSON.stringify(byLevel)});
      await walletLedger(upId,'referral-commission',commission,'Level '+level+' referral commission ('+rates[level-1]+'%) · '+plan,'');
      await pushNotif(upId,'referral','Referral commission: ৳'+commission,'রেফারেল কমিশন: ৳'+commission,'Level '+level);
      out.push({level,userId:String(upId),commission,rate:rates[level-1]}); }
    cur=up; }
  return out;
}
function couponDiscount(c, amount){
  amount=Number(amount);
  if(!c||c.deleted==='1') fail(404,'Coupon not found','কুপন পাওয়া যায়নি');
  if(Number(c.expires)>0&&Date.now()>Number(c.expires)) fail(410,'This coupon has expired','এই কুপনের মেয়াদ শেষ');
  if(Number(c.maxUses||0)>0&&Number(c.used||0)>=Number(c.maxUses)) fail(409,'This coupon has reached its use limit','এই কুপনের ব্যবহারের সীমা শেষ');
  if(Number(c.minAmount||0)>0&&amount<Number(c.minAmount)) fail(422,'This coupon needs a minimum amount of ৳'+Number(c.minAmount),'এই কুপনের জন্য কমপক্ষে ৳'+Number(c.minAmount)+' লাগবে');
  let d=c.type==='percent'?amount*Number(c.value||0)/100:Number(c.value||0);
  d=money(Math.max(0,Math.min(d, amount>1?amount-1:0)));
  return {discount:d,total:money(amount-d)};
}
async function resolveUserCoupon(ownerUid, code, amount){
  code=String(code||'').trim().toUpperCase(); if(!code) return {code:'',discount:0,total:Number(amount)};
  const c=await R.hgetall('coupon:'+ownerUid+':'+code);
  const r=couponDiscount(c,amount);
  return {code,discount:r.discount,total:r.total,coupon:c};
}
const invDueTs = v => { if(!v) return 0; const m=String(v).match(/^(\d{4})-(\d{2})-(\d{2})/); if(m) return new Date(+m[1],+m[2]-1,+m[3],23,59,59).getTime(); const t=Date.parse(v); return isFinite(t)?t:0; };
const pubInvoice = inv => { if(!inv) return inv; const due=Math.max(0,money(Number(inv.total||0)-Number(inv.paidAmount||0))); const base=due<=0?'paid':(inv.status||'unpaid'); const overdue=due>0&&invDueTs(inv.dueDate)>0&&Date.now()>invDueTs(inv.dueDate);
  return {ref:inv.ref,uid:inv.uid,customer:inv.customer||'',phone:inv.phone||'',email:inv.email||'',address:inv.address||'',customerAddress:inv.address||'',items:parseJ(inv.items,[]),total:Number(inv.total||0),paidAmount:Number(inv.paidAmount||0),due,status:overdue?'overdue':base,baseStatus:base,overdue,note:inv.note||'',dueDate:inv.dueDate||'',created:Number(inv.created||0),storeId:inv.storeId||'',template:/^i([1-9]|10)$/.test(inv.template||'')?inv.template:'i1',invoiceTemplate:/^i([1-9]|10)$/.test(inv.template||'')?inv.template:'i1'}; };
const pubTicket = tk => tk && ({id:tk.id,uid:tk.uid,userName:tk.userName||'',userEmail:tk.userEmail||'',subject:tk.subject||'',category:tk.category||'general',priority:tk.priority||'normal',status:tk.status||'open',messages:parseJ(tk.messages,[]),created:Number(tk.created||0),updated:Number(tk.updated||tk.created||0)});
const pubCoupon = c => c && ({code:c.code,type:c.type,value:Number(c.value||0),minAmount:Number(c.minAmount||0),maxUses:Number(c.maxUses||0),used:Number(c.used||0),expires:Number(c.expires||0),created:Number(c.created||0)});
const pubStore = st => st && ({id:st.id,uid:st.uid,name:st.name||'',businessName:st.businessName||'',brandName:st.businessName||st.name||'',domain:st.domain||'',whatsapp:st.whatsapp||'',supportEmail:st.supportEmail||'',logo:st.logo?'/api/media/'+st.logo:'',hasApiKey:!!st.apiKeyHash,apiKeyMasked:st.apiKeyLast4?('sk_••••••••'+st.apiKeyLast4):'',apiKeyLast4:st.apiKeyLast4||'',wallets:parseJ(st.wallets,{}),smsSenders:normalizeSmsSenders(parseJ(st.smsSenders,[])),created:Number(st.created||0)});
async function loadStore(uid, storeId){
  if(!storeId) return null;
  const st=await R.hgetall('store:'+String(storeId).replace(/[^A-Za-z0-9]/g,''));
  if(!st||st.deleted==='1'||String(st.uid)!==String(uid)) fail(404,'Store not found','স্টোর পাওয়া যায়নি');
  return st;
}

const VERIFY_MODES=['trx','sender','unique'];
const normVerifyMode=(v,d)=>VERIFY_MODES.includes(String(v||'').toLowerCase())?String(v).toLowerCase():(d||'trx');
const verifyWindowOf=us=>Math.min(180,Math.max(1,Math.floor(Number(us&&us.verifyWindowMin)||15)));
function parseManualSms(text){ let r=parseSms(text); if(r.ok) return r; const t=String(text||'').replace(/\s+/g,' ').trim();
  let m=t.match(/(?:Tk\.?|BDT|৳)\s*([\d,]+(?:\.\d+)?)/iu)||t.match(/([\d,]+\.\d{2})\b/); const amount=m?parseFloat(m[1].replace(/,/g,'')):null;
  m=t.match(/(?:\+?88)?[\s-]?(01[3-9][\d\-\s]{7,11}\d)/u); const sender=m?m[1].replace(/\D/g,'').slice(-11):'';
  m=t.match(/(?:Trx\s*ID|Txn\s*ID|TrxId|TxnId|Transaction\s*ID)\s*[:\-]?\s*([A-Z0-9]{6,20})/i); const trx=m?m[1].toUpperCase():'';
  return {amount,sender,trx,ok:amount>0}; }
async function sendTelegram(uid,text){ try{ const us=await R.hgetall('user:'+uid)||{}; if(!us.telegramBotToken||!us.telegramChatId||us.telegramNotify==='0') return {ok:false,skipped:true};
  const base=(ENV.TELEGRAM_API_BASE||'https://api.telegram.org').replace(/\/$/,'');
  const ac=new AbortController(); const t=setTimeout(()=>ac.abort(),4000);
  try{ const r=await fetch(base+'/bot'+us.telegramBotToken+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:us.telegramChatId,text:String(text).slice(0,1000)}),signal:ac.signal});
    let j={}; try{j=await r.json();}catch{} return {ok:r.ok&&j.ok!==false,status:r.status}; } finally{clearTimeout(t);} }catch(e){ return {ok:false,error:String(e&&e.message||e).slice(0,120)}; } }
async function walletLedger(uid,type,amount,note,ref){
  let bal;
  if (B7) bal = await B7.adjustHashNumber('user:'+uid,'balance',Number(amount),{min:0});
  else { const us=await R.hgetall('user:'+uid)||{}; bal=money(Number(us.balance||0)+Number(amount));
    if(bal<0) fail(402,'Insufficient wallet balance','ওয়ালেট ব্যালেন্স যথেষ্ট নয়');
    await R.hset('user:'+uid,{balance:bal}); }
  const e={id:rand(4),type,amount:money(amount),balanceAfter:bal,note:String(note||'').slice(0,200),ref:ref||'',at:Date.now()};
  await R.lpush('walletledger:'+uid,JSON.stringify(e)); await R.ltrim('walletledger:'+uid,0,199); return e; }
async function creditTopup(reqId,via){ const t=await R.hgetall('topup:'+reqId); if(!t||t.credited==='1') return false;
  if (B7) { const won = await B7.casHashField('topup:'+reqId,'credited',[''],{status:'approved',credited:'1',via:via||'',approvedAt:Date.now()}); if(!won) return false; }
  else await R.hset('topup:'+reqId,{status:'approved',credited:'1',via:via||'',approvedAt:Date.now()});
  await walletLedger(t.uid,'topup',Number(t.amount),'Add Funds top-up ('+(via||'approved')+')',t.ref||'');
  await pushNotif(t.uid,'wallet','Balance added: ৳'+Number(t.amount),'ব্যালেন্স যোগ হয়েছে: ৳'+Number(t.amount),''); return true; }
async function checkSenderSuspicious(p){
  try{
    if(!p.sender||p.suspSender==='1') return;
    const day0=new Date(); day0.setHours(0,0,0,0);
    const refs=await R.zrevrange('user:'+p.uid+':payments',0,299);
    const pays=(await R.hgetallMany(refs.map(r=>'payment:'+r))).filter(Boolean);
    const n=pays.filter(x=>x.sender===p.sender&&Number(x.created)>=day0.getTime()).length;
    if(n>=5){ await R.hset('payment:'+p.ref,{suspSender:'1'}); await pushSuspicious('sender-repeat','Sender '+p.sender+' made '+n+' payments today',p.ref,p.uid,p.amount); }
  }catch{}
}
async function checkDupTrx(p){
  try{
    if(!p.trx) return;
    const prev=await R.get('trxidx:'+p.trx);
    if(prev&&prev!==p.ref) await pushSuspicious('duplicate-trx','TrxID '+p.trx+' also used on '+prev,p.ref,p.uid,p.amount);
    else await R.set('trxidx:'+p.trx,p.ref);
  }catch{}
}



class HttpError extends Error { constructor(http, msg, bn) { super(msg); this.http = http; this.bn = bn || msg; } }
const fail = (c, en, bn) => { throw new HttpError(c, en, bn); };
const rand = n => crypto.randomBytes(n).toString('hex');
const b64u = b => Buffer.from(b).toString('base64url');
const hmac = s => crypto.createHmac('sha256', SECRET()).update(s).digest('base64url');
async function signUser(uid, extra, ttlSec){ const us=await R.hgetall('user:'+uid)||{}; return sign({ u:String(uid), sv:String(us.tokenVersion||'1'), ...(extra||{}) }, ttlSec||30*86400); }
function sign(payload, ttlSec) { const p = b64u(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec })); return p + '.' + hmac(p); }
function verify(tok) {
  if (!tok || !tok.includes('.')) return null; const [p, s] = tok.split('.');
  const good = hmac(p); if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return null;
  try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.exp > Date.now() / 1000 ? o : null; } catch { return null; }
}
function hashPass(p) { const salt = rand(8); return salt + ':' + crypto.scryptSync(p, salt, 32).toString('hex'); }
function checkPass(p, h) { const [salt, hex] = String(h).split(':'); if (!salt || !hex) return false; const a = crypto.scryptSync(p, salt, 32); const b = Buffer.from(hex, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); }
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
const parseJ = (v, d) => { try { const x = JSON.parse(v || ''); return x == null ? d : x; } catch { return d; } };

// --- SMS প্রেরক (masking নাম / নম্বর) ---
// MFS গুলো masking নামে SMS পাঠায় (যেমন bKash, Nagad), কিছু ব্যাংক নম্বর থেকে পাঠায়।
// তাই মার্চেন্ট প্রেরকের নাম এবং/অথবা নম্বর সেট করতে পারে; যেকোনো একটি মিললেই চলবে।
const SENDER_ALIASES = { bkash:'bkash', nagad:'nagad', rocket:'rocket', dbblrocket:'rocket', rocketdbbl:'rocket', upay:'upay', tap:'tap', trustaxiatapay:'tap', okwallet:'okwallet', ok:'okwallet', ipay:'ipay', surecash:'surecash', mcash:'mcash', mycash:'mycash', cellfin:'cellfin' };
const normSenderName = v => { const k = String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return SENDER_ALIASES[k] || k; };
const normSenderNumber = v => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('880') && d.length > 10) d = d.slice(2); return d; };
function normalizeSmsSenders(input) {
  let items = [];
  if (Array.isArray(input)) items = input;
  else if (input && typeof input === 'object') items = [input];
  else if (input !== undefined && input !== null && String(input).trim()) items = String(input).split(/[\n;]/);
  const out = [], seen = new Set();
  for (let x of items) {
    let name = '', number = '';
    if (x && typeof x === 'object') { name = String(x.name || x.senderName || x.masking || '').trim(); number = String(x.number || x.senderNumber || x.phone || '').trim(); }
    else {
      const raw = String(x || '').trim(); if (!raw) continue;
      const parts = raw.split(/[,|:\t]/).map(z => z.trim()).filter(Boolean);
      if (parts.length >= 2) { name = parts[0]; number = parts.slice(1).join(' '); }
      else if (/^\+?[\d\s\-()]+$/.test(raw) && raw.replace(/\D/g, '').length >= 4) number = raw;
      else name = raw;
    }
    name = name.slice(0, 40);
    number = normSenderNumber(number).slice(0, 15);
    if (number && number.length < 4) number = '';
    if (!name && !number) continue;
    const key = normSenderName(name) + '|' + number;
    if (seen.has(key)) continue; seen.add(key);
    out.push({ name, number });
    if (out.length >= 20) break;
  }
  return out;
}
const smsSendersOf = us => normalizeSmsSenders(parseJ(us && us.smsSenders, null) || parseJ(us && us.smsNumbers, []));
async function allSmsSenders(uid, us){ let list=smsSendersOf(us); try{ const ids=await R.smembers('user:'+uid+':stores'); const sts=(await R.hgetallMany(ids.map(i=>'store:'+i))).filter(x=>x&&x.deleted!=='1'); for(const st of sts) list=list.concat(normalizeSmsSenders(parseJ(st.smsSenders,[]))); }catch{} return normalizeSmsSenders(list); }
function senderAllowed(senders, fromRaw) {
  const list = normalizeSmsSenders(senders);
  if (!list.length) return true;               // কিছু সেট না থাকলে আগের আচরণ
  const from = String(fromRaw || '').trim();
  if (!from) return true;                      // প্রেরক জানা না থাকলে আটকানো হবে না
  const fromName = normSenderName(from), fromNum = normSenderNumber(from);
  return list.some(x => {
    if (x.name && fromName && normSenderName(x.name) === fromName) return true;
    if (x.number && fromNum) {
      const n = normSenderNumber(x.number);
      if (n === fromNum) return true;
      if (n.length >= 10 && fromNum.length >= 10 && n.slice(-10) === fromNum.slice(-10)) return true;
    }
    return false;
  });
}

const WALLET_KEYS = ['bkash','nagad','rocket','upay','tap','okwallet','ipay','surecash','mcash','mycash','cellfin','tallypay','upi','grm','bank','banglaqr','banglamultiqr','tallykhataqr','npsb',...BANK_KEYS,'binance','bybit','payeer','cryptocoin',...PROCESSOR_KEYS];
const PLANS = { trial: { name: 'Free Trial', days: 3, stores: 1, devices: 1, tx: 25, links: 25 }, starter: { name: 'Starter', price: 499, stores: 1, devices: 1, tx: 100, links: 100 }, pro: { name: 'Pro', price: 999, stores: 5, devices: 5, tx: 0, links: 0 }, business: { name: 'Business', price: 1499, stores: 0, devices: 0, tx: 0, links: 0 } };
function planState(us, g) {
  us = us || {};
  const now = Date.now();
  const trialEnds = Number(us.trialEnds || 0) || (Number(us.created || now) + 3 * 864e5);
  const plan = us.plan || ''; const planExpires = Number(us.planExpires || 0);
  const all = planLimits(g);
  const withLim = (key, base) => { const lim = all[key] || { stores:0, devices:0, tx:0, links:0 }; return { ...base, stores: lim.stores, devices: lim.devices, tx: lim.tx, links: lim.tx, limits: lim }; };
  if (plan && PLANS[plan] && planExpires > now) return withLim(plan, { plan, label: PLANS[plan].name, active: true, trial: false, expires: planExpires, trialEnds });
  if (now < trialEnds) return withLim('trial', { plan: 'trial', label: 'Free Trial', active: true, trial: true, expires: trialEnds, trialEnds });
  return { plan: plan || 'none', label: plan && PLANS[plan] ? PLANS[plan].name : 'No plan', active: false, trial: false, expires: planExpires || trialEnds, trialEnds, stores: 0, devices: 0, tx: 0, links: 0, limits: { stores:0, devices:0, tx:0, links:0 } };
}
async function enforceStoreLimit(uid){
  const owner = await R.hgetall('user:' + uid) || {};
  const ps = planState(owner, await getGlobal());
  if (!ps.active || !(ps.stores > 0)) return ps;
  const ids = await R.smembers('user:' + uid + ':stores');
  const existing = (await R.hgetallMany(ids.map(i => 'store:' + i))).filter(x => x && x.deleted !== '1').length;
  if (existing >= ps.stores) fail(402, 'Your ' + ps.label + ' plan allows ' + ps.stores + ' store(s). Upgrade your plan to add more stores.', 'আপনার ' + ps.label + ' প্ল্যানে ' + ps.stores + 'টি স্টোর চলবে। আরও স্টোর যোগ করতে প্ল্যান আপগ্রেড করুন।');
  return ps;
}
// ইমেইল provider (Resend অথবা SMTP) সেট থাকলেই OTP যাচাই চালু; না থাকলে বন্ধ।
// EMAIL_VERIFICATION=on দিলে জোর করে চালু, =off দিলে provider থাকলেও বন্ধ।
const emailProviderSet = () => !!((ENV.RESEND_API_KEY && ENV.EMAIL_FROM) || (ENV.SMTP_HOST && (ENV.SMTP_FROM || ENV.EMAIL_FROM)));
const emailVerificationOn = () => { const v = String(ENV.EMAIL_VERIFICATION || '').trim().toLowerCase(); if (['off', '0', 'false', 'no'].includes(v)) return false; if (['on', '1', 'true', 'yes'].includes(v)) return true; return emailProviderSet(); };
const isVerified = us => !emailVerificationOn() || us.verified === '1' || us.verified === 1 || (!('verified' in us) && !!us.apiKey); // যাচাই বন্ধ থাকলে সবাই verified; পুরনো ইউজার migration
async function audit(action, detail) { try { await R.lpush('admin:audit', JSON.stringify({ action, detail: String(detail || '').slice(0, 200), at: Date.now() })); await R.ltrim('admin:audit', 0, 99); } catch { /* ignore */ } }
const addrOf = v => { const m = /<([^>]+)>/.exec(String(v || '')); return (m ? m[1] : String(v || '')).trim(); };
function sendSmtp(to, subject, text) {
  // হালকা SMTP client (কোনো dependency ছাড়া): SMTP_HOST, SMTP_PORT (465=SSL, 587=STARTTLS), SMTP_USER, SMTP_PASS, SMTP_FROM/EMAIL_FROM
  return new Promise(resolve => {
    const net = require('net'), tls = require('tls');
    const host = ENV.SMTP_HOST, port = Number(ENV.SMTP_PORT || 587), from = ENV.SMTP_FROM || ENV.EMAIL_FROM;
    let sock, buf = '', step = 0, done = false;
    const finish = ok => { if (done) return; done = true; try { sock && sock.end(); } catch { /* ignore */ } resolve(ok); };
    const timer = setTimeout(() => finish(false), 9000);
    const send = line => sock.write(line + '\r\n');
    const cmds = [];
    if (ENV.SMTP_USER) cmds.push('AUTH LOGIN', Buffer.from(String(ENV.SMTP_USER)).toString('base64'), Buffer.from(String(ENV.SMTP_PASS || '')).toString('base64'));
    cmds.push('MAIL FROM:<' + addrOf(from) + '>', 'RCPT TO:<' + addrOf(to) + '>', 'DATA',
      'From: ' + from + '\r\nTo: ' + to + '\r\nSubject: ' + subject + '\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n' + String(text).replace(/\n\./g, '\n..') + '\r\n.');
    const onData = chunk => {
      buf += chunk.toString();
      let i; while ((i = buf.indexOf('\r\n')) > -1) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (/^\d{3}-/.test(line)) continue; // multiline reply-এর মাঝের লাইন
        const code = Number(line.slice(0, 3));
        if (code >= 400) { clearTimeout(timer); return finish(false); }
        if (step === 0) { step = 1; send('EHLO ' + SITE().replace(/[^A-Za-z0-9.-]/g, '')); }
        else if (step === 1 && port !== 465 && ENV.SMTP_SECURE !== '1' && ENV.SMTP_STARTTLS !== 'off') {
          step = 2; send('STARTTLS');
        } else if (step === 2) {
          step = 3;
          const plain = sock; plain.removeListener('data', onData);
          sock = tls.connect({ socket: plain, servername: host }, () => { sock.on('data', onData); send('EHLO ' + SITE().replace(/[^A-Za-z0-9.-]/g, '')); });
          sock.on('error', () => { clearTimeout(timer); finish(false); });
        } else if (cmds.length) send(cmds.shift());
        else { clearTimeout(timer); send('QUIT'); return finish(true); }
      }
    };
    sock = (port === 465 || ENV.SMTP_SECURE === '1')
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });
    sock.on('data', onData);
    sock.on('error', () => { clearTimeout(timer); finish(false); });
  });
}
async function sendEmail(to, subject, text) {
  if (ENV.RESEND_API_KEY && ENV.EMAIL_FROM) {
    try { const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + ENV.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: ENV.EMAIL_FROM, to: [to], subject, text }) }); if (r.ok) return true; } catch { /* SMTP চেষ্টা হবে */ }
  }
  if (ENV.SMTP_HOST && (ENV.SMTP_FROM || ENV.EMAIL_FROM)) { const okSmtp = await sendSmtp(to, subject, text); if (okSmtp) return true; }
  // provider আছে কিন্তু পাঠানো ব্যর্থ: retry queue-তে রাখা হয় (cron/lazy process)
  if (emailProviderSet() && B7) { try { await B7.enqueue('email', { to, subject, text: String(text).slice(0,4000) }); return true; } catch {} }
  return false; // provider না থাকলে OTP যাচাই বন্ধ থাকে; reset token admin panel-এ দেখা যাবে (fallback)
}
function totpOk(secret, code) {
  code = String(code || '').replace(/\D/g, ''); if (!/^[0-9]{6}$/.test(code)) return false;
  const b32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of String(secret).toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += b32.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) || []).map(b => parseInt(b, 2)));
  for (const w of [-1, 0, 1]) {
    const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + w));
    const h = crypto.createHmac('sha1', key).update(ctr).digest(); const o = h[h.length - 1] & 15;
    const val = String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
    if (same(val, code)) return true;
  }
  return false;
}
let QRGEN = null; try { QRGEN = require('./qrcode-generator'); } catch { QRGEN = null; }
function qrSvg(payload) {
  if (!QRGEN || !payload) return '';
  try {
    const qr = QRGEN(0, 'M'); qr.addData(String(payload)); qr.make();
    const n = qr.getModuleCount(), cell = 8, quiet = 2, size = (n + quiet * 2) * cell; let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + (c + quiet) * cell + ' ' + (r + quiet) * cell + 'h' + cell + 'v' + cell + 'h-' + cell + 'z';
    return 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#111"/></svg>').toString('base64');
  } catch { return ''; }
}
const isBdMobile = v => /^(?:\+?880|0)1[3-9]\d{8}$/.test(String(v || '').replace(/[\s-]/g, ''));
const validCryptoDest = v => { const x = String(v || '').trim(); if (!x || isBdMobile(x)) return ''; if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(x)) return x; if (/^0x[a-fA-F0-9]{40}$/.test(x)) return x; if (/^\d{6,14}$/.test(x)) return x; if (/^[A-Za-z0-9_@.\-]{6,80}$/.test(x) && !/^01\d+$/.test(x)) return x; return ''; };
async function merchantMethods(uid, storeId, amount) { amount = Number(amount) || 0; const usage = await recvUsage(uid);
  const us = await R.hgetall('user:' + uid) || {};
  let wallets = parseJ(us.wallets, {});
  if (storeId) {
    const st = await R.hgetall('store:' + String(storeId).replace(/[^A-Za-z0-9]/g, ''));
    if (st && st.deleted !== '1' && String(st.uid) === String(uid)) {
      const sw = parseJ(st.wallets, {});
      if (sw && Object.keys(sw).length) wallets = sw;
    }
  }
  const g = await getGlobal();
  const ms = await methodsAll();
  const bankW = wallets.bank || {}; const userVerifyMode=normVerifyMode(us.verifyMode,'sender'); const cryptoQr=parseJ(us.cryptoQr,{});
  return ms.filter(m => m.enabled === '1').map(m => { // v9: admin OFF = never at checkout, no bank/QR exemption
    const w = wallets[m.key] || {};
    const mtype = isBankKey(m.key) ? 'Personal' : QR_KEYS.includes(m.key) ? 'Bangla QR' : normalizeType(w.type || m.mtype);
    const isQr = mtype === 'Bangla QR';
    const qrId = isQr ? (us.banglaQr || w.qr || '') : (w.qr || ''); // v9: merchant's own QR only; admin/global QR does not configure a merchant method
    const kind0 = methodKind(m.key, mtype);
    const allNumbers = isQr ? [] : numbersOf(w); // v9: merchant numbers only; admin method number is not merchant details
    const limits = kind0 === 'mfs' ? recvLimits(g, mtype, w) : { day:Number(w.limitDay)||0, month:Number(w.limitMonth)||0 };
    const numUsage = numberUsage(usage, m.key, allNumbers, limits, amount);
    const picked = pickNumber(numUsage);
    const number = isQr ? '' : (kind0 === 'crypto' ? validCryptoDest(w.uid || w.address || w.trc20 || w.bep20 || (isBdMobile(w.number) ? '' : w.number)) : (picked || (numUsage.slice().sort((a,b)=>limitPctOf(a)-limitPctOf(b))[0]||{}).number || allNumbers[0] || ''));
    const coins = m.key==='cryptocoin' ? coinList(us,g) : []; const hasDetails = isQr ? !!qrId : m.key==='cryptocoin' ? coins.some(c=>c.configured) : !!(number || w.trc20 || w.bep20); const configured = m.enabled === '1' && w.enabled !== false && hasDetails; // v9 strict: ON + merchant number/details set, else hidden at checkout
    const custom = m.stepsCustom === '1' && normalizeType(m.mtype) === mtype && !isBankKey(m.key);
    const bankName = isBankKey(m.key) ? String(w.bankName || m.name || '') : '';
    const branch = isBankKey(m.key) ? String(w.branch || '') : '';
    const accountName = isBankKey(m.key) ? String(w.accountName || '') : '';
    const kind = methodKind(m.key, mtype);
    const network = String(w.network || m.network || '').trim();
    const asset = String(w.asset || m.asset || '').trim();
    const note = String(w.note || m.note || '').trim();
    const fillBank = t => String(t || '').replace(/\{bankName\}/g, bankName || m.name).replace(/\{branch\}/g, branch || '-').replace(/\{accountName\}/g, accountName || '-').replace(/\{network\}/g, network || '-').replace(/\{asset\}/g, asset || '-');
    return { key:m.key, name: (m.key==='bank'&&bankName)?bankName:m.name, external:isProcessorKey(m.key)||m.key==='payeer', externalNote:(isProcessorKey(m.key)||m.key==='payeer')?'External processor: money goes directly to the merchant account. Verification is manual by TxID/hash — no automatic verification.':'', externalNoteBn:(isProcessorKey(m.key)||m.key==='payeer')?'বাইরের প্রসেসর: টাকা সরাসরি মার্চেন্টের অ্যাকাউন্টে যাবে। TxID/hash দিয়ে হাতে যাচাই হবে — অটো যাচাই নেই।':'', hasApiKey:!!w.apiKeyHash, apiKeyLast4:w.apiKeyLast4||'', color:m.color, logo:m.logo, enabled:true, number, mtype, mlabel:m.mlabel||'', kind, feePercent:Math.min(50,Math.max(0,Number(w.feePercent!==undefined&&w.feePercent!==''?w.feePercent:m.feePercent)||0)), feeFlat:Math.min(100000,Math.max(0,Number(w.feeFlat!==undefined&&w.feeFlat!==''?w.feeFlat:m.feeFlat)||0)), feeType:(w.feeType||m.feeType)==='flat'?'flat':'percent', feeBearer:(w.feeBearer||m.feeBearer)==='merchant'?'merchant':'customer', verifyMode:normVerifyMode(w.verifyMode||m.verifyMode,userVerifyMode), design:/^d([1-9]|10)$/.test(w.design||m.design||'')?(w.design||m.design):'', verifyWindowMin:verifyWindowOf(us),
      address: kind === 'crypto' ? validCryptoDest(w.address || w.trc20 || w.bep20 || number) : '', uid: kind === 'crypto' ? validCryptoDest(w.uid || (isBdMobile(w.number) ? '' : w.number)) : '', network, asset, note, coins,
      cryptoRate: kind==='crypto' ? (Number(w.rate)||Number(us.cryptoRate)||Number(g.cryptoRate)||120) : 0,
      addresses: kind==='crypto' ? [['UID',validCryptoDest(w.uid || (isBdMobile(w.number) ? '' : w.number))],['TRC20',validCryptoDest(w.trc20)],['BEP20',validCryptoDest(w.bep20)]].filter(x=>x[1]).map(x=>({network:x[0],address:x[1],qr:(cryptoQr[m.key+'_'+x[0].toLowerCase()]?'/api/media/'+cryptoQr[m.key+'_'+x[0].toLowerCase()]:qrSvg(x[1])),qrUploaded:!!cryptoQr[m.key+'_'+x[0].toLowerCase()]})) : [],
      directNote: kind==='crypto' ? ((isProcessorKey(m.key)||m.key==='payeer')?'External processor: money goes directly to the merchant account. Verification is manual by TxID/hash — no automatic verification.':'USDT goes directly to the merchant wallet. Converting USDT to BDT is the merchant own job; no exchanger/custody is involved.') : '',
      directNoteBn: kind==='crypto' ? 'USDT সরাসরি মার্চেন্টের ওয়ালেটে যাবে। USDT থেকে BDT করা মার্চেন্টের নিজের কাজ; এখানে কোনো exchanger/custody নেই।' : '',
      cryptoRisk: kind === 'crypto' ? CRYPTO_RISK_EN : '', cryptoRiskBn: kind === 'crypto' ? CRYPTO_RISK_BN : '',
      riskNote: kind === 'crypto' ? CRYPTO_RISK_EN : '', riskNoteBn: kind === 'crypto' ? CRYPTO_RISK_BN : '',
      bankName, branch, accountName, accountNumber: isBankKey(m.key) ? number : '',
      steps: fillBank(custom ? m.steps : defSteps(m.key,'bn',mtype)), stepsEn: fillBank(custom ? m.stepsEn : defSteps(m.key,'en',mtype)),
      qr: qrId ? '/api/media/' + qrId : '', qrSource: qrId ? 'user' : '',
      numbers:numUsage, numberCount:allNumbers.length, selectedNumber:number, rotation:allNumbers.length>1, limitDay:limits.day, limitMonth:limits.month, limitReached:allNumbers.length>0 && !numUsage.some(x=>x.eligible), limitPercent:numUsage.length?Math.min(...numUsage.map(n=>Math.max(limitPctOf(n), amount&&n.limitDay?Math.round((n.dayUsed+amount)/n.limitDay*100):0, amount&&n.limitMonth?Math.round((n.monthUsed+amount)/n.limitMonth*100):0))):0, limitLevel:numUsage.length?limitLevelOf(Math.min(...numUsage.map(n=>Math.max(limitPctOf(n), amount&&n.limitDay?Math.round((n.dayUsed+amount)/n.limitDay*100):0)))):'ok', limitWarning:!numUsage.length?'':Math.min(...numUsage.map(n=>Math.max(limitPctOf(n), amount&&n.limitDay?Math.round((n.dayUsed+amount)/n.limitDay*100):0, amount&&n.limitMonth?Math.round((n.monthUsed+amount)/n.limitMonth*100):0)))>=100?'full':Math.min(...numUsage.map(limitPctOf))>=80?'near':'', configured, merchantQr: !!qrId, needsBanglaQr: isQr && !qrId };
  });
}
async function apiAuth(key){ key=String(key||'').trim(); if(key.length<10) return null;
  const sid=await R.get('storeapikeyhash:'+sha(key));
  if(sid){ const st=await R.hgetall('store:'+sid); if(st&&st.deleted!=='1'&&st.apiKeyHash===sha(key)){ const ow=await R.hgetall('user:'+st.uid); if(!ow||ow.deleted==='1'||ow.suspended==='1') return null; return {uid:String(st.uid),storeId:String(st.id)}; } return null; }
  if (typeof PM !== 'undefined' && PM && PM.apiKeyAuth) { try { const sc = await PM.apiKeyAuth(key); if (sc && sc.uid) { const ow3 = await R.hgetall('user:' + sc.uid); if (!ow3 || ow3.deleted === '1' || ow3.suspended === '1') return null; return { uid: String(sc.uid), storeId: '', scopes: sc.scopes || [], keyId: sc.keyId || '' }; } } catch {} }
  const uid=await apiKeyUid(key); if(!uid) return null;
  const ow2=await R.hgetall('user:'+uid); if(!ow2||ow2.deleted==='1'||ow2.suspended==='1') return null;
  return {uid:String(uid),storeId:''}; }
async function apiKeyUid(key) {
  key = String(key || '').trim(); if (key.length < 10) return null;
  let uid = await R.get('apikeyhash:' + sha(key));
  if (uid) { try { const us0 = await R.hgetall('user:' + uid) || {}; await R.hset('user:' + uid, { apiCalls: Number(us0.apiCalls || 0) + 1, apiLastUsed: Date.now() }); } catch {} return uid; }
  uid = await R.get('apikey:' + key); // legacy plaintext key — migrate to hashed
  if (uid) {
    const us = await R.hgetall('user:' + uid);
    if (us && isVerified(us)) { await R.set('apikeyhash:' + sha(key), uid); await R.hset('user:' + uid, { apiKeyHash: sha(key), apiKeyLast4: key.slice(-4), apiKey: '' }); await R.del('apikey:' + key); }
    return uid;
  }
  return null;
}
async function issueApiKey(uid) {
  const us = await R.hgetall('user:' + uid) || {};
  if (us.apiKeyHash) await R.del('apikeyhash:' + us.apiKeyHash);
  if (us.apiKey) await R.del('apikey:' + us.apiKey);
  const key = 'ak_' + rand(20);
  await R.set('apikeyhash:' + sha(key), uid);
  await R.hset('user:' + uid, { apiKeyHash: sha(key), apiKeyLast4: key.slice(-4), apiKey: '', apiKeyRevoked: '' });
  return key;
}

// ---------- ডিফল্ট মাধ্যম ----------
const DEFAULTS = [
  ['bkash', 'bKash', '#E2136E', 1, 'png'], ['nagad', 'Nagad', '#F6921E', 1, 'png'], ['rocket', 'Rocket', '#8C3494', 1, 'png'],
  ['upay', 'Upay', '#FDB913', 1, 'png'], ['tap', 'Tap', '#00A859', 1, 'png'], ['okwallet', 'OK Wallet', '#E31E24', 1, 'png'],
  ['mcash', 'mCash', '#00843D', 1, 'svg'], ['surecash', 'SureCash', '#E4002B', 1, 'svg'], ['ucash', 'UCash', '#0057A8', 0, 'svg'],
  ['mycash', 'MyCash', '#6A1B9A', 1, 'svg'], ['ipay', 'iPay', '#00A3E0', 1, 'svg'], ['cellfin', 'CellFin', '#7C3AED', 1, 'svg'], ['bank', 'Bank Transfer', '#334155', 1, 'svg'], ['banglaqr', 'Bangla QR', '#0F766E', 1, 'png'], ['binance', 'Binance Pay', '#F0B90B', 1, 'svg'], ['bybit', 'Bybit', '#17181E', 1, 'svg'],
  ['tallypay','TallyPay','#0A7D4F',1,'svg'], ['payeer','Payeer','#2B6CB0',1,'svg'], ['npsb','NPSB','#14532D',1,'svg'], ['banglamultiqr','Bangla Multiple QR','#B91C1C',1,'svg'],
  ...BANK_METHODS.map(b=>[b[0],b[1],'#334155',1,b[0]==='bank_ab'?'png':'svg']),
  ['nowpayments','NOWPayments','#6D28D9',1,'svg'], ['oxapay','OxaPay','#0369A1',1,'svg'], ['cryptomus','Cryptomus','#7C3AED',1,'svg'], ['coinpayments','CoinPayments','#B45309',1,'svg'],
  ['upi','UPI','#0F766E',1,'svg'], ['grm','GRM','#7C2D12',1,'svg'], ['tallykhataqr','BanglaQR TallyKhata','#B45309',1,'svg'], ['cryptocoin','Crypto (Multi-coin)','#111827',1,'svg']
];
function defSteps(key, l, type) {
  type = normalizeType(type);
  const man = ['mcash','surecash','ucash','mycash','ipay','tallypay'].includes(key) || isBankKey(key);
  if (key === 'cryptocoin') return (l === 'en'
    ? ['Choose your coin and network on this page.','{number} Send exactly the coin amount shown to this merchant address.','Double-check the coin, network and address — crypto transfers cannot be reversed.','After sending, submit the TXID here. The merchant verifies manually; there is no automatic on-chain verification.']
    : ['এই পেজে আপনার কয়েন ও নেটওয়ার্ক বাছুন।','{number} দেখানো ঠিক পরিমাণ কয়েন এই মার্চেন্ট ঠিকানায় পাঠান।','কয়েন, নেটওয়ার্ক ও ঠিকানা ভালো করে মিলিয়ে নিন — ক্রিপ্টো ট্রান্সফার ফেরত আনা যায় না।','পাঠানোর পর এখানে TXID জমা দিন। মার্চেন্ট হাতে যাচাই করবেন; অটো on-chain যাচাই নেই।']).join('\n');
  if (key === 'upi') return (l === 'en'
    ? ['Open your UPI app (Google Pay / PhonePe / Paytm or your bank app).','Choose Pay / Send money.','{number} Enter this UPI ID as the receiver and check the merchant name.','Enter the amount ৳{amount} equivalent as agreed with the merchant and confirm with your UPI PIN.','Keep the UTR / Transaction ID.']
    : ['আপনার UPI অ্যাপ খুলুন (Google Pay / PhonePe / Paytm বা ব্যাংক অ্যাপ)।','Pay / Send money বাছুন।','{number} প্রাপক হিসেবে এই UPI ID দিন এবং মার্চেন্টের নাম মিলিয়ে নিন।','মার্চেন্টের সাথে ঠিক করা ৳{amount} সমমূল্যের পরিমাণ দিয়ে UPI PIN দিয়ে নিশ্চিত করুন।','UTR / Transaction ID টি রেখে দিন।']).join('\n');
  if (key === 'grm') return (l === 'en'
    ? ['Open your GRM app/account and log in.','Choose Send / Pay.','{number} Enter this GRM number/ID as the receiver.','Send ৳{amount} and confirm.','Keep the Transaction ID.']
    : ['আপনার GRM অ্যাপ/অ্যাকাউন্ট খুলে লগইন করুন।','Send / Pay বাছুন।','{number} প্রাপক হিসেবে এই GRM নম্বর/ID দিন।','৳{amount} পাঠিয়ে নিশ্চিত করুন।','Transaction ID টি রেখে দিন।']).join('\n');
  if (key === 'tallykhataqr') return (l === 'en'
    ? ['Open your TallyKhata / Bangla QR supported app and log in.','{qr} Download the BanglaQR TallyKhata image below, or scan it from another phone.','Scan or upload the QR in the app.','Check that the amount is ৳{amount}, enter your PIN and complete the payment.','Keep the Transaction ID.']
    : ['TallyKhata / Bangla QR চলবে এমন অ্যাপ খুলে লগইন করুন।','{qr} নিচের BanglaQR TallyKhata ছবিটি ডাউনলোড করুন, অথবা অন্য ফোন থেকে স্ক্যান করুন।','অ্যাপে QR স্ক্যান বা আপলোড করুন।','পরিমাণ ৳{amount} দেখে PIN দিয়ে পেমেন্ট সম্পন্ন করুন।','Transaction ID টি রেখে দিন।']).join('\n');
  if (isProcessorKey(key) || key === 'payeer') return (l === 'en'
    ? ['Pay with {name} — this is an external processor; money goes directly to the merchant account.','{number} Use this merchant address/UID as the receiver.','Send the equivalent of ৳{amount} (the merchant confirms the final rate).','After paying, submit the TxID / hash here. The merchant verifies manually — there is no automatic verification.']
    : ['{name} দিয়ে পেমেন্ট করুন — এটি বাইরের প্রসেসর; টাকা সরাসরি মার্চেন্টের অ্যাকাউন্টে যাবে।','{number} প্রাপক হিসেবে এই মার্চেন্ট ঠিকানা/UID দিন।','৳{amount}-এর সমমূল্যের পরিমাণ পাঠান (চূড়ান্ত রেট মার্চেন্ট নিশ্চিত করবেন)।','পেমেন্ট শেষে এখানে TxID / hash জমা দিন। মার্চেন্ট হাতে যাচাই করবেন — অটো যাচাই নেই।']).join('\n');
  if (isCryptoKey(key)) return (l === 'en'
    ? ['Open your {name} app/account and log in.', 'Choose Pay / Transfer (Send).', '{number} Enter this UID/address as the receiver.', 'Network: {network}. Double-check the network and address before sending.', 'Send the equivalent of ৳{amount} (the merchant confirms the final rate).', 'After sending, submit the TxID/TxHash here. Warning: a transfer to a wrong network/address cannot be reversed.']
    : ['আপনার {name} অ্যাপ/অ্যাকাউন্ট খুলে লগইন করুন।', 'Pay / Transfer (Send) অপশনটি বাছাই করুন।', '{number} প্রাপক হিসেবে এই UID/ঠিকানাটি দিন।', 'নেটওয়ার্ক: {network}। পাঠানোর আগে নেটওয়ার্ক ও ঠিকানা ভালো করে মিলিয়ে নিন।', '৳{amount}-এর সমমূল্যের পরিমাণ পাঠান (চূড়ান্ত রেট মার্চেন্ট নিশ্চিত করবেন)।', 'পাঠানোর পর এখানে TxID/TxHash জমা দিন। সতর্কতা: ভুল নেটওয়ার্ক/ঠিকানায় পাঠালে লেনদেন ফেরত আনা যায় না।']).join('\n');
  if (key === 'banglamultiqr') return (l === 'en'
    ? ['Open any MFS/bank app that supports Bangla QR and log in.','{qr} Download the Bangla Multiple QR image below, or scan it from another phone.','In the app, go to Bangla QR / QR scan and upload or scan the QR.','Check that the amount is ৳{amount}.','Enter your PIN and complete the payment. Keep the Transaction ID.']
    : ['Bangla QR চলবে এমন যেকোনো MFS/ব্যাংক অ্যাপ খুলে লগইন করুন।','{qr} নিচের Bangla Multiple QR ছবিটি ডাউনলোড করুন, অথবা অন্য ফোন থেকে স্ক্যান করুন।','অ্যাপে Bangla QR / QR স্ক্যান অপশনে গিয়ে QR আপলোড বা স্ক্যান করুন।','পরিমাণ ৳{amount} আছে কিনা দেখুন।','PIN দিয়ে পেমেন্ট সম্পন্ন করুন। Transaction ID টি রেখে দিন।']).join('\n');
  if (isBankKey(key)) return (l === 'en'
    ? ['Open your bank app or go to your bank branch.', 'Choose fund transfer / BEFTN / NPSB to another bank account.', 'Bank: {bankName}, Branch: {branch}, Account name: {accountName}.', '{number} Enter this account number as the receiver.', 'Transfer ৳{amount} and keep the Transaction ID / reference.']
    : ['আপনার ব্যাংক অ্যাপ খুলুন অথবা ব্যাংক শাখায় যান।', 'অন্য ব্যাংক অ্যাকাউন্টে ফান্ড ট্রান্সফার / BEFTN / NPSB বাছাই করুন।', 'ব্যাংক: {bankName}, শাখা: {branch}, অ্যাকাউন্টের নাম: {accountName}।', '{number} প্রাপক হিসেবে এই অ্যাকাউন্ট নম্বরটি দিন।', '৳{amount} পাঠিয়ে Transaction ID / রেফারেন্সটি রেখে দিন।']).join('\n');
  const T = {
    'Personal': l === 'en'
      ? ['Open your {name} app and log in.', 'Choose "Send Money".', '{number} Enter this number as the receiver.', 'Enter the amount ৳{amount}.', 'Enter your PIN and confirm. Keep the Transaction ID.']
      : ['আপনার {name} অ্যাপটি খুলে লগইন করুন।', '"Send Money" অপশনটি বাছাই করুন।', '{number} প্রাপক হিসেবে এই নম্বরটি দিন।', 'পরিমাণ হিসেবে ৳{amount} দিন।', 'PIN দিয়ে নিশ্চিত করুন। Transaction ID টি রেখে দিন।'],
    'Merchant': l === 'en'
      ? ['Open your {name} app and log in.', 'Choose "Payment".', '{number} Enter this merchant number.', 'Enter the amount ৳{amount}.', 'Enter your PIN and confirm. Keep the Transaction ID.']
      : ['আপনার {name} অ্যাপটি খুলে লগইন করুন।', '"Payment" অপশনটি বাছাই করুন।', '{number} এই মার্চেন্ট নম্বরটি দিন।', 'পরিমাণ হিসেবে ৳{amount} দিন।', 'PIN দিয়ে নিশ্চিত করুন। Transaction ID টি রেখে দিন।'],
    'Agent': l === 'en'
      ? ['Go to any {name} agent point (or open the {name} app).', 'Ask for "Cash In" (in the app, choose Cash In if available).', '{number} Give this number to the agent.', 'Pay the agent ৳{amount} in cash.', 'Wait for the confirmation SMS and keep the Transaction ID.']
      : ['যেকোনো {name} এজেন্ট পয়েন্টে যান (অথবা {name} অ্যাপ খুলুন)।', '"Cash In" করতে বলুন (অ্যাপে থাকলে Cash In বাছাই করুন)।', '{number} এজেন্টকে এই নম্বরটি দিন।', 'এজেন্টকে নগদ ৳{amount} দিন।', 'নিশ্চিতকরণ SMS আসা পর্যন্ত অপেক্ষা করুন এবং Transaction ID টি রেখে দিন।'],
    'Bangla QR': l === 'en'
      ? ['Open your {name} app and log in.', '{qr} Download the Bangla QR image below. If you are on another phone, you can also scan it directly.', 'In the app, go to "Bangla QR" / QR scan and upload the downloaded QR image from your gallery (or scan it).', 'Check that the amount is ৳{amount}.', 'Enter your PIN and complete the payment. Keep the Transaction ID.']
      : ['আপনার {name} অ্যাপটি খুলে লগইন করুন।', '{qr} নিচের Bangla QR ছবিটি ডাউনলোড করুন। অন্য ফোনে থাকলে সরাসরি স্ক্যানও করতে পারেন।', 'অ্যাপে "Bangla QR" / QR স্ক্যান অপশনে গিয়ে গ্যালারি থেকে ডাউনলোড করা QR ছবিটি আপলোড করুন (অথবা স্ক্যান করুন)।', 'পরিমাণ ৳{amount} আছে কিনা দেখুন।', 'PIN দিয়ে পেমেন্ট সম্পন্ন করুন। Transaction ID টি রেখে দিন।']
  };
  let lines = T[type];
  if (man && type === 'Personal') lines = l === 'en' ? ['In your {name} app choose "Send Money".', '{number} Send ৳{amount} to this number.', 'Keep the Transaction ID.'] : ['আপনার {name} অ্যাপে "Send Money" বাছাই করুন।', '{number} এই নম্বরে ৳{amount} পাঠান।', 'Transaction ID টি রেখে দিন।'];
  return lines.join('\n');
}
async function methodsAll() {
  let keys = await R.smembers('methods');
  const missing = DEFAULTS.filter(d => !keys.includes(d[0]));
  if (missing.length) {
    const cmds = []; missing.forEach(d => { const i = DEFAULTS.indexOf(d);
      cmds.push(['HSET', 'method:' + d[0], 'key', d[0], 'name', d[1], 'color', d[2], 'number', '', 'mtype', QR_KEYS.includes(d[0]) ? 'Bangla QR' : 'Personal', 'mlabel', '', 'stepsCustom', '', 'steps', defSteps(d[0], 'bn', QR_KEYS.includes(d[0]) ? 'Bangla QR' : 'Personal'), 'stepsEn', defSteps(d[0], 'en', QR_KEYS.includes(d[0]) ? 'Bangla QR' : 'Personal'), 'qr', '', 'network', '', 'asset', '', 'note', '', 'logo', 'assets/logos/' + d[0] + '.' + d[4], 'enabled', d[3], 'sort', i]);
      cmds.push(['SADD', 'methods', d[0]]);
    }); await R.pipe(cmds); keys = [...new Set([...keys, ...DEFAULTS.map(d => d[0])])];
  }
  // একবারের migration: পুরনো DB-তে বন্ধ থাকা নতুন মাধ্যমগুলো চালু করা; পরে অ্যাডমিন চাইলে বন্ধ করতে পারবেন
  try { const g0 = await getGlobal();
    if (g0.methodsV2 !== '1') { const cmds = ['ipay','surecash','mcash','mycash','binance','bybit'].filter(k => keys.includes(k)).map(k => ['HSET', 'method:' + k, 'enabled', '1']);
      cmds.push(['HSET', 'global:settings', 'methodsV2', '1']); await R.pipe(cmds); }
    if (g0.methodsV3 !== '1') { const cmds = ['tallypay','payeer','npsb','banglamultiqr',...BANK_KEYS,...PROCESSOR_KEYS].filter(k => keys.includes(k)).map(k => ['HSET', 'method:' + k, 'enabled', '1']);
      cmds.push(['HSET', 'global:settings', 'methodsV3', '1']); await R.pipe(cmds); }
    if (g0.methodsV4 !== '1') { const cmds = ['upi','grm','tallykhataqr','cryptocoin'].filter(k => keys.includes(k)).map(k => ['HSET', 'method:' + k, 'enabled', '1']);
      cmds.push(['HSET', 'global:settings', 'methodsV4', '1']); await R.pipe(cmds); }
  } catch {}
  return (await R.hgetallMany(keys.map(k => 'method:' + k))).filter(Boolean).sort((a, b) => a.sort - b.sort);
}
const pubMethod = m => { const mt = normalizeType(m.mtype); const custom = m.stepsCustom === '1'; const kind = methodKind(m.key, mt);
  return { key: m.key, name: m.name, color: m.color, external: isProcessorKey(m.key)||m.key==='payeer', externalNote: (isProcessorKey(m.key)||m.key==='payeer')?'External processor: money goes directly to the merchant account. Verification is manual by TxID/hash — no automatic verification.':'', number: mt === 'Bangla QR' ? '' : (m.number || ''), mtype: mt, mlabel: m.mlabel || '', stepsCustom: custom, kind,
    address: kind === 'crypto' ? (m.number || '') : '', uid: kind === 'crypto' ? (m.number || '') : '',
    network: m.network || '', asset: m.asset || '', note: m.note || '', feePercent:Math.min(50,Math.max(0,Number(m.feePercent)||0)), feeFlat:Math.min(100000,Math.max(0,Number(m.feeFlat)||0)), feeType:m.feeType==='flat'?'flat':'percent', feeBearer:m.feeBearer==='merchant'?'merchant':'customer', verifyMode:normVerifyMode(m.verifyMode,'trx'), design:/^d([1-9]|10)$/.test(m.design||'')?m.design:'',
    cryptoRisk: kind === 'crypto' ? CRYPTO_RISK_EN : '', cryptoRiskBn: kind === 'crypto' ? CRYPTO_RISK_BN : '',
    steps: custom ? m.steps : defSteps(m.key, 'bn', mt), stepsEn: custom ? m.stepsEn : defSteps(m.key, 'en', mt),
    logo: m.logo, qr: m.qr ? '/api/media/' + m.qr : '', enabled: m.enabled === '1' }; };

// ---------- পেমেন্ট ----------
const parseMetadata = v => { if (v === undefined || v === null || v === '') return ''; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch { return String(v); } };
const normalizeMetadata = v => { if (v === undefined || v === null || v === '') return ''; if (typeof v === 'string') return v.slice(0, 2000); try { return JSON.stringify(v).slice(0, 2000); } catch { return String(v).slice(0, 2000); } };
const pubPay = p => p && ({ ref: p.ref, amount: Number(p.amount), baseAmount: Number(p.baseAmount||p.amount), payAmount: Number(p.payAmount||p.amount), totalAmount: Number(p.payAmount||p.amount), feePercent: Number(p.feePercent||0), feeFlat: Number(p.feeFlat||0), feeType: p.feeType==='flat'?'flat':'percent', feeAmount: Number(p.feeAmount||0), feeBearer: p.feeBearer||'customer', uniqueSuffix: Number(p.uniqueSuffix||0), verifyMode: p.verifyMode||'sender', verifyWindowMin: Number(p.verifyWindowMin||15), design: p.design||'', purpose: p.purpose||'', cryptoRate:Number(p.cryptoRate||0), usdtAmount:Number(p.usdtAmount||0), cryptoCoin:p.cryptoCoin||'', cryptoAmount:Number(p.cryptoAmount||0), cryptoAddress:p.cryptoAddress||'', cryptoNetwork:p.cryptoNetwork||'', estoreOrderId:p.estoreOrderId||'', productId:p.productId||'', status: p.status, method: p.method || '', receiverNumber: p.receiverNumber || '', sender: p.sender || '', trx: p.trx || '', via: p.via || '', note: p.note || '', created: Number(p.created), expiresAt: Number(p.expiresAt || (Number(p.created) + 15 * 60000)), paidAt: Number(p.paidAt) || 0, returnUrl: p.returnUrl || '', adminNote: p.adminNote || '', callback: p.callback || '', invoiceRef: p.invoiceRef || '', storeId: p.storeId || '', coupon: p.coupon || '', discount: Number(p.discount || 0), customerName: p.customerName || '', customerPhone: p.customerPhone || '', customerEmail: p.customerEmail || '', successUrl: p.successUrl || p.returnUrl || '', cancelUrl: p.cancelUrl || '', metadata: parseMetadata(p.metadata), refunded: p.refunded === '1', refundNote: p.refundNote || '', abVariant: p.abVariant || '' });
const pubPayPublic = p => p && ({ ref:p.ref, amount:Number(p.amount), payAmount:Number(p.payAmount||p.amount), totalAmount:Number(p.payAmount||p.amount), feeAmount:Number(p.feeAmount||0), feeBearer:p.feeBearer||'customer', discount:Number(p.discount||0), coupon:p.coupon||'', status:p.status, method:p.method||'', receiverNumber:p.receiverNumber||'', verifyMode:p.verifyMode||'sender', verifyWindowMin:Number(p.verifyWindowMin||15), design:p.design||'', cryptoCoin:p.cryptoCoin||'', cryptoAmount:Number(p.cryptoAmount||0), cryptoAddress:p.cryptoAddress||'', cryptoNetwork:p.cryptoNetwork||'', cryptoRate:Number(p.cryptoRate||0), note:p.note||'', trx:p.trx||'', sender:p.sender||'', baseAmount:Number(p.baseAmount||p.amount), uniqueSuffix:Number(p.uniqueSuffix||0), abVariant:p.abVariant||'', purpose:p.purpose||'', created:Number(p.created), expiresAt:Number(p.expiresAt||(Number(p.created)+15*60000)), paidAt:Number(p.paidAt)||0, refunded:p.refunded==='1' });
async function sendWebhook(uid, url, payloadObj) {
  let body = JSON.stringify(payloadObj); let encrypted=false;
  try{ const us=uid?await R.hgetall('user:'+uid)||{}:{}; 
    if(us.webhookEncryption==='1'&&us.webhookSecret){ const key=crypto.createHash('sha256').update(String(us.webhookSecret)).digest();
      const iv=crypto.randomBytes(12); const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
      const data=Buffer.concat([cipher.update(body,'utf8'),cipher.final()]); const tag=cipher.getAuthTag();
      body=JSON.stringify({encrypted:true,alg:'AES-256-GCM',iv:iv.toString('base64'),tag:tag.toString('base64'),data:data.toString('base64')}); encrypted=true; }
  }catch{}
  const secretForSig=(()=>{return ENV.WEBHOOK_SECRET||ENV.SESSION_SECRET||'';})();
  const sig = crypto.createHmac('sha256', secretForSig).update(body).digest('hex');
  let status = 0, ok = false, err = '';
  const whHeaders = { 'Content-Type': 'application/json', 'X-Signature': sig, 'X-Webhook-Signature': sig, ...(encrypted?{'X-Webhook-Encrypted':'AES-256-GCM'}:{}) };
  try {
    if (B7) { const chk = await B7.resolveAndCheck(url); if (!chk.ok) { err = 'blocked: ' + chk.reason; }
      else { const r = await B7.safeFetch(url, { method: 'POST', headers: whHeaders, body, timeoutMs: 6000 }); status = r.status; ok = r.ok; } }
    else { const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 6000);
      try { const r = await fetch(url, { method: 'POST', headers: whHeaders, body, signal: ac.signal }); status = r.status; ok = r.ok; } finally { clearTimeout(t); } }
  } catch (e) { err = String(e && e.message || e).slice(0, 120); }
  const log = { id: rand(4), ref: payloadObj.ref || '', event: payloadObj.event || '', url: String(url).slice(0, 200), status, ok, err, encrypted, at: Date.now() };
  try { await R.lpush('whlog:' + uid, JSON.stringify(log)); await R.ltrim('whlog:' + uid, 0, 49); } catch {}
  if (!ok && uid && !payloadObj._retry && B7) { try { await B7.enqueue('webhook', { uid:String(uid), url:String(url).slice(0,300), payload: JSON.stringify(payloadObj).slice(0,4000), ref: payloadObj.ref||'' }, 60000); } catch {} }
  else if (!ok && uid && typeof GX !== 'undefined' && GX) GX.webhookFailed(uid, url, payloadObj, log).catch(() => {});
  return log;
}
async function webhook(p) {
  let url = p.callback || '';
  if (!url && p.uid) { const us = await R.hgetall('user:' + p.uid) || {}; url = us.webhookUrl || ''; }
  if (!url) return null;
  return sendWebhook(p.uid, url, { event: 'payment.' + p.status, eventId: rand(8), timestamp: Date.now(), ref: p.ref, amount: Number(p.amount), payAmount: Number(p.payAmount || p.amount), method: p.method, status: p.status, trx: p.trx || '', sender: p.sender || '' });
}
async function finalize(ref, status, via, trx, note) {
  const p = await R.hgetall('payment:' + ref); if (!p || !['verifying', 'created'].includes(p.status)) return false;
  if (B7) { // atomic claim: concurrent approve/auto-match-এর মধ্যে একজনই জিতবে
    const won = await B7.casHashField('payment:' + ref, 'status', ['verifying','created'], { status, via, paidAt: status === 'paid' ? Date.now() : (p.paidAt || ''), ...(trx?{trx}:{}) });
    if (!won) return false; p._claimed = '1';
  }
  if (status === 'paid' && p.purpose === 'wallet_topup' && via !== 'admin') return false; // top-up credit: admin approval only, never owner/manual/auto
  const upd = { status, via, paidAt: status === 'paid' ? Date.now() : (p.paidAt || '') }; if (trx) upd.trx = trx; if (note) upd.adminNote = String(note).slice(0, 300);
  if (status === 'paid') {   // প্রতিটি সফল পেমেন্টে পরের ডিজাইন (ঘুরে ঘুরে)
    const us = await R.hgetall('user:' + p.uid) || {}; const list = userDesigns(us); const n = await R.incr('rot:' + p.uid);
    upd.design = list[(n - 1) % list.length];
  }
  if (!p._claimed) await R.hset('payment:' + ref, upd); else if (upd.design || upd.adminNote) await R.hset('payment:' + ref, { ...(upd.design?{design:upd.design}:{}), ...(upd.adminNote?{adminNote:upd.adminNote}:{}) });
  await R.srem('pending', ref);
  if (status === 'paid' && p.invoiceRef) {
    try { const inv = await R.hgetall('invoice:' + p.invoiceRef);
      if (inv && inv.deleted !== '1') { const paidAmount = money(Number(inv.paidAmount || 0) + Number(p.amount || 0) + Number(p.discount || 0));
        const total = Number(inv.total || 0);
        await R.hset('invoice:' + inv.ref, { paidAmount, status: paidAmount >= total - 0.01 ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid') }); }
    } catch {}
  }
  await pushActivity('payment-' + status, ref + ' · ৳' + Number(p.amount) + (via ? ' · ' + via : ''), p.uid); await R.lpush('results', ref); await R.ltrim('results', 0, 49);
  if(status==='paid'&&p.purpose==='wallet_topup'&&p.topupId){ try{await creditTopup(p.topupId,'checkout');}catch{} }
  if(p.estoreOrderId){ try{ await R.hset('estoreorder:'+p.estoreOrderId,{status:status==='paid'?'paid':'failed',paymentRef:p.ref,updatedAt:Date.now()}); }catch{} }
  await webhook({ ...p, ...upd });
  await sendTelegram(p.uid,(status==='paid'?'Payment successful':'Payment failed')+'\nRef: '+p.ref+'\nAmount: ৳'+Number(p.payAmount||p.amount)+(p.method?'\nMethod: '+p.method:'')+(trx?'\nTrxID: '+trx:''));
  if (status === 'paid' && p.coupon) { try { if (B7) await B7.incrementCapped('coupon:' + p.uid + ':' + String(p.coupon).toUpperCase(), 'used', 0); else { const c=await R.hgetall('coupon:'+p.uid+':'+String(p.coupon).toUpperCase()); if(c) await R.hset('coupon:'+p.uid+':'+String(p.coupon).toUpperCase(),{used:Number(c.used||0)+1}); } } catch {} }
  if (status === 'paid') { notifyLimitAlerts(p.uid).catch(()=>{}); FX.onPaid({ ...p, ...upd }).catch(()=>{}); if (typeof GX !== 'undefined' && GX) GX.onPaid({ ...p, ...upd }).catch(()=>{}); if (typeof D5 !== 'undefined' && D5) D5.onPaid({ ...p, ...upd }).catch(()=>{}); if (typeof S6 !== 'undefined' && S6) S6.onPaid({ ...p, ...upd }).catch(()=>{}); if (typeof V7 !== 'undefined' && V7 && V7.onPaid) V7.onPaid({ ...p, ...upd }).catch(()=>{}); }
  await pushNotif(p.uid, 'payment', status === 'paid' ? 'Payment successful' : 'Payment failed', status === 'paid' ? 'পেমেন্ট সফল' : 'পেমেন্ট ব্যর্থ', p.ref + ' · ৳' + Number(p.amount) + (note ? ' · ' + note : ''));
  return true;
}
// SMS match lifecycle: waiting -> matched | not-matched (কারণসহ). কোনো SMS চিরদিন "checking" থাকবে না।
const SMS_MATCH_AGE_MS = 2 * 3600000; // এর বেশি পুরনো SMS আর auto-match হবে না (stale guard)
function smsCandidateOk(p, r) {
  const want = Number(p.payAmount || p.amount);
  if (Math.abs(Number(r.amount) - want) >= 0.01) return false;
  if (Number(r.created || 0) < Number(p.created || 0) - 30 * 60000) return false; // SMS payment তৈরির একটু আগে এলেও চলবে
  if (r.gateway && p.method && r.gateway !== p.method) return false;
  if (p.trx && r.trx) return r.trx === p.trx;
  const mode = normVerifyMode(p.verifyMode, 'sender');
  if (mode === 'unique') return true;
  if (p.sender) return r.s10 === last10(p.sender);
  return p.status === 'created'; // sender submit হয়নি: শুধু একটাই candidate হলে match (নিচে যাচাই)
}
async function openPaymentsOf(uid) {
  const refs = await R.zrevrange('user:' + uid + ':payments', 0, 49);
  const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
  const now = Date.now();
  return pays.filter(p => ['created', 'verifying'].includes(p.status) && !isCryptoKey(p.method) && p.riskHold !== '1'
    && now <= Number(p.expiresAt || (Number(p.created) + 15 * 60000)) + Number(p.verifyWindowMin || 15) * 60000);
}
function smsMatchState(r, openPays) {
  if (r.matched) return { state: 'matched', reason: '', reasonBn: 'মিলেছে', reasonEn: 'Matched' };
  const age = Date.now() - Number(r.created || 0);
  const cands = (openPays || []).filter(p => smsCandidateOk(p, r));
  if (cands.length === 1 && age <= SMS_MATCH_AGE_MS) return { state: 'waiting', reason: 'candidate', reasonBn: 'মিল খোঁজা চলছে', reasonEn: 'Waiting to match' };
  if (age > SMS_MATCH_AGE_MS) return { state: 'not-matched', reason: 'too-old', reasonBn: 'মেলেনি — SMS পুরনো হয়ে গেছে। টাকা পেয়ে থাকলে পেমেন্ট হাতে অনুমোদন করুন', reasonEn: 'Not matched — SMS is too old. Approve the payment manually if you received the money' };
  const sameAmt = (openPays || []).filter(p => Math.abs(Number(p.payAmount || p.amount) - Number(r.amount)) < 0.01);
  if (cands.length > 1) return { state: 'not-matched', reason: 'ambiguous', reasonBn: 'মেলেনি — একই পরিমাণের একাধিক পেমেন্ট অপেক্ষমাণ। সঠিকটি হাতে অনুমোদন করুন', reasonEn: 'Not matched — several payments of this amount are waiting. Approve the right one manually' };
  if (sameAmt.length && sameAmt.some(p => p.sender && r.s10 !== last10(p.sender)))
    return { state: 'not-matched', reason: 'sender-mismatch', reasonBn: 'মেলেনি — checkout-এ দেওয়া sender number এই SMS-এর নম্বরের সাথে মেলেনি। হাতে অনুমোদন করুন', reasonEn: 'Not matched — sender number given at checkout differs from this SMS. Approve manually' };
  if (sameAmt.length) return { state: 'not-matched', reason: 'window', reasonBn: 'মেলেনি — পেমেন্টের সময়সীমার বাইরে। হাতে অনুমোদন করুন', reasonEn: 'Not matched — outside the payment time window. Approve manually' };
  return { state: 'not-matched', reason: 'no-payment', reasonBn: 'মেলেনি — এই পরিমাণের কোনো অপেক্ষমাণ পেমেন্ট নেই। Customer checkout-এ sender number submit করেছে কিনা দেখুন, নাহলে হাতে অনুমোদন করুন', reasonEn: 'Not matched — no waiting payment of this amount. Check the customer submitted the sender number at checkout, or approve manually' };
}
async function logSmsOutcome(r, st) { // matched/not-matched একবারই log হবে (loggedState দিয়ে dedupe) — web+app একই activity
  try { if (!r || !st || st.state === 'waiting' || r.loggedState === st.state) return;
    await R.hset('received:' + r.id, { loggedState: st.state }); r.loggedState = st.state;
    await pushActivity(st.state === 'matched' ? 'sms-matched' : 'sms-not-matched',
      '৳' + Number(r.amount) + ' · ' + (r.sender || '') + (r.matched ? ' · ' + r.matched : '') + (st.reason ? ' · ' + st.reason : ''), r.uid);
  } catch {} }
async function smsStates(uid, recs) {
  const open = await openPaymentsOf(uid);
  const out = recs.map(r => ({ ...smsMatchState(r, open) }));
  for (let i = 0; i < recs.length; i++) await logSmsOutcome(recs[i], out[i]);
  return out;
}
async function autoMatch() {
  const refs = await R.smembers('pending'); let n = 0; const uids = new Set();
  for (const ref of refs) {
    const p = await R.hgetall('payment:' + ref); if (!p || p.status !== 'verifying') { await R.srem('pending', ref); continue; }
    const exp = Number(p.expiresAt || (Number(p.created) + 15 * 60000));
    if (Date.now() > exp + Number(p.verifyWindowMin || 15) * 60000) { // verifying মেয়াদ: payment window-এর দ্বিগুণ, তারপর expired
      await R.hset('payment:' + ref, { status: 'expired' }); await R.srem('pending', ref); continue;
    }
    if (p.riskHold === '1') continue; if (isCryptoKey(p.method)) continue;
    uids.add(String(p.uid));
    const ids = await R.smembers('unmatched:' + p.uid); if (!ids.length) continue;
    const recs = await R.hgetallMany(ids.map(i => 'received:' + i));
    const hit = recs.filter(Boolean).find(r => Date.now() - Number(r.created || 0) <= SMS_MATCH_AGE_MS && smsCandidateOk(p, r) && (p.sender || (p.trx && r.trx === p.trx) || normVerifyMode(p.verifyMode, 'sender') === 'unique'));
    if (!hit) continue;
    if (await finalize(ref, 'paid', 'auto', hit.trx)) { await R.hset('received:' + hit.id, { matched: ref }); hit.matched = ref; await logSmsOutcome(hit, { state: 'matched' }); await R.srem('unmatched:' + p.uid, hit.id); n++; }
  }
  // Customer টাকা পাঠিয়েছে কিন্তু checkout-এ sender submit করেনি (status=created):
  // ঠিক একটাই candidate payment থাকলে match — নাহলে কারণ দেখিয়ে not-matched থাকবে।
  const recent = (await R.hgetallMany((await R.lrange('received:all', 0, 29)).map(i => 'received:' + i))).filter(Boolean);
  recent.forEach(r => { if (!r.matched) uids.add(String(r.uid)); });
  for (const uid of uids) {
    const ids = await R.smembers('unmatched:' + uid); if (!ids.length) continue;
    const recs = (await R.hgetallMany(ids.map(i => 'received:' + i))).filter(Boolean);
    for (const r of recs) {
      if (Date.now() - Number(r.created || 0) > SMS_MATCH_AGE_MS) { await R.srem('unmatched:' + uid, r.id); continue; }
      const open = await openPaymentsOf(uid);
      const cands = open.filter(p => smsCandidateOk(p, r));
      if (cands.length !== 1) continue;
      const p = cands[0];
      if (await finalize(p.ref, 'paid', 'auto', r.trx)) { await R.hset('received:' + r.id, { matched: p.ref }); r.matched = p.ref; await logSmsOutcome(r, { state: 'matched' }); await R.srem('unmatched:' + uid, r.id); n++; }
    }
  }
  return n;
}
async function createPayment(uid, amount, note, callback, returnUrl, opts) { opts = opts || {};
  if (amount === '' || amount === null || amount === undefined) fail(422, 'Amount is required', 'পরিমাণ দেওয়া বাধ্যতামূলক');
  amount = Number(amount);
  if (!isFinite(amount) || amount < 1) fail(422, 'Amount must be at least ৳1', 'পরিমাণ কমপক্ষে ৳১ হতে হবে');
  if (amount > 500000) fail(422, 'Amount cannot be more than ৳500,000', 'পরিমাণ ৳৫,০০,০০০-এর বেশি হতে পারবে না');
  amount = Math.round(amount * 100) / 100;
  const owner = await R.hgetall('user:' + uid) || {};
  if (owner.suspended === '1') fail(403, 'Your account is suspended. Contact support.', 'আপনার অ্যাকাউন্ট স্থগিত করা হয়েছে। সাপোর্টে যোগাযোগ করুন।');
  const g0 = await getGlobal(); if (maintenanceLive(g0)) fail(503, 'The site is under maintenance. Please try again later.', 'সাইটে রক্ষণাবেক্ষণ চলছে। একটু পরে আবার চেষ্টা করুন।');
  if (!isVerified(owner)) fail(403, 'Verify your email first to create payments', 'পেমেন্ট তৈরি করতে আগে ইমেইল যাচাই করুন');
  const ps = planState(owner, g0);
  if (!ps.active) fail(402, 'Your free trial has ended. Choose a plan (Starter/Pro) from Billing to continue creating payment links.', 'আপনার ফ্রি ট্রায়াল শেষ। পেমেন্ট লিংক তৈরি চালিয়ে যেতে Billing থেকে প্ল্যান (Starter/Pro) বাছুন।');
  if (ps.tx > 0) {
    const refs = await R.zrange('user:' + uid + ':payments', 0, -1); const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    if (pays.filter(x => Number(x.created) >= monthStart.getTime()).length >= ps.tx) fail(402, 'Your ' + ps.label + ' plan limit is reached (' + ps.tx + ' transactions this month). Upgrade your plan to create more payment links.', 'আপনার ' + ps.label + ' প্ল্যানের সীমা শেষ (এই মাসে ' + ps.tx + 'টি লেনদেন)। আরও পেমেন্ট লিংক তৈরি করতে প্ল্যান আপগ্রেড করুন।');
  }
  if (callback && !/^https?:\/\//i.test(callback)) callback = '';
  if (callback && B7 && !B7.assertPublicUrl(callback).ok) callback = '';
  if (returnUrl && !/^https?:\/\//i.test(returnUrl)) returnUrl = '';
  let successUrl = String(opts.successUrl || returnUrl || ''); if (successUrl && !/^https?:\/\//i.test(successUrl)) successUrl = '';
  let cancelUrl = String(opts.cancelUrl || ''); if (cancelUrl && !/^https?:\/\//i.test(cancelUrl)) cancelUrl = '';
  if (!returnUrl) returnUrl = successUrl;
  if (typeof GX !== 'undefined' && GX) await GX.checkBlacklist(uid, opts.customerPhone, opts.customerEmail);
  const ref = 'P' + rand(6).toUpperCase(); const _ckList = userCheckoutDesigns(owner); const _ckN = await R.incr('ckrot:' + uid); const checkoutDesign = _ckList[(_ckN - 1) % _ckList.length];
  await R.hset('payment:' + ref, { ref, uid, amount, status: 'created', method: '', sender: '', trx: '', via: '', note: String(note || '').slice(0, 200), callback: callback || '', returnUrl: returnUrl || '', created: Date.now(), expiresAt: Date.now() + verifyWindowOf(owner) * 60000, verifyWindowMin: verifyWindowOf(owner), verifyMode: normVerifyMode(owner.verifyMode,'sender'), baseAmount: amount, payAmount: amount, feePercent:0, feeFlat:0, feeType:'percent', feeAmount:0, feeBearer:'customer', uniqueSuffix:0, purpose:String(opts.purpose||''), topupId:String(opts.topupId||''),
    invoiceRef: String(opts.invoiceRef || ''), storeId: String(opts.storeId || ''), coupon: String(opts.coupon || ''), discount: Number(opts.discount || 0),
    checkoutDesign, estoreOrderId:String(opts.estoreOrderId||''), productId:String(opts.productId||''), customerName: String(opts.customerName || '').slice(0, 100), customerPhone: String(opts.customerPhone || '').replace(/[^0-9+]/g, '').slice(0, 15), customerEmail: String(opts.customerEmail || '').trim().toLowerCase().slice(0, 100), successUrl, cancelUrl, metadata: normalizeMetadata(opts.metadata) });
  await R.zadd('user:' + uid + ':payments', Date.now(), ref);
  if (typeof GX !== 'undefined' && GX) await GX.assignAb(uid, ref);
  // coupon 'used' এখন payment paid হলেই বাড়ে (finalize-এ), creation-এ নয়
  const fr = fraudRules(g0);
  if (fr.maxAmount > 0 && amount > fr.maxAmount) { await R.del('payment:' + ref); await R.zrem('user:' + uid + ':payments', ref); await pushSuspicious('over-max', 'Payment ৳' + amount + ' blocked over max ৳' + fr.maxAmount, ref, uid, amount); fail(422, 'Amount is above the allowed maximum ৳' + fr.maxAmount, 'পরিমাণ অনুমোদিত সর্বোচ্চ ৳' + fr.maxAmount + '-এর বেশি'); }
  if (amount >= fr.largeAmount) await pushSuspicious('large-amount', 'Payment ৳' + amount + ' is at/above ৳' + fr.largeAmount, ref, uid, amount);
  if (fr.velocityCount > 0) { const refs2 = await R.zrevrange('user:' + uid + ':payments', 0, 99); const recent = (await R.hgetallMany(refs2.map(r => 'payment:' + r))).filter(x => x && Number(x.created) >= Date.now() - fr.velocityWindowMin * 60000);
    if (recent.length > fr.velocityCount) await pushSuspicious('velocity', recent.length + ' payments in ' + fr.velocityWindowMin + ' min (limit ' + fr.velocityCount + ')', ref, uid, amount); }
  await pushActivity(opts.source || 'payment-create', ref + ' · ৳' + amount, uid);
  return ref;
}
async function loadPay(ref) {
  const p = await R.hgetall('payment:' + String(ref || '').replace(/[^A-Z0-9]/gi, ''));
  if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
  const exp = Number(p.expiresAt || (Number(p.created) + 15 * 60000));
  if (p.status === 'created' && Date.now() > exp) { p.status = 'expired'; p.expiresAt = exp; await R.hset('payment:' + p.ref, { status: 'expired', expiresAt: exp }); }
  if (p.status === 'verifying' && Date.now() > exp + Number(p.verifyWindowMin || 15) * 60000) { p.status = 'expired'; await R.hset('payment:' + p.ref, { status: 'expired' }); await R.srem('pending', p.ref); }
  return p;
}

// ---------- ডিভাইস ----------
async function deviceByKey(key) {
  key = String(key || '').trim(); if (key.length < 10) return null;
  let id = await R.get('devkeyhash:' + sha(key));
  if (!id) { id = await R.get('devkey:' + key); if (id) { await R.set('devkeyhash:' + sha(key), id); await R.del('devkey:' + key); await R.hset('device:' + id, { apiKeyHash: sha(key), apiKeyLast4: key.slice(-4), apiKey: '' }); } }
  if (!id) return null;
  const d = await R.hgetall('device:' + id); if (!d) return null;
  await R.hset('device:' + id, { lastSeen: Math.floor(Date.now() / 1000) });
  const u = await R.hgetall('user:' + d.uid); d.uname = u ? u.name : ''; return d;
}
const online = d => d.lastSeen && (Date.now() / 1000 - Number(d.lastSeen)) < 600;
async function storeSms(d, message, extra) { extra=extra||{};
  const r = extra.manual?parseManualSms(message):parseSms(message); if (!r.ok) return { connected: true, ignored: true, parsed:r };
  if (r.trx && (await R.set('rtrx:' + d.uid + ':' + r.trx, '1', 'NX')) === null) return { connected: true, duplicate: true };
  const id = await R.incr('seq:received');
  await R.hset('received:' + id, { id, uid: d.uid, deviceId: d.id||'', amount: r.amount, sender: r.sender, s10: last10(r.sender), trx: r.trx, gateway:String(extra.gateway||'').toLowerCase().slice(0,30), source:extra.manual?'manual':'device', matched: '', raw: String(message).slice(0, 600), created: Date.now() }); await R.lpush('user:'+d.uid+':received',id); await R.ltrim('user:'+d.uid+':received',0,499);
  await R.sadd('unmatched:' + d.uid, id); await R.lpush('received:all', id); await R.ltrim('received:all', 0, 99);
  if(d.id){try{await R.hset('device:'+d.id,{lastSmsAt:Date.now(),lastSeen:Math.floor(Date.now()/1000),appVersion:String(extra.appVersion||'').slice(0,20)});}catch{}}
  await pushActivity('sms-received', '৳' + r.amount + ' · ' + r.sender + (r.trx ? ' · Trx ' + r.trx : ''), d.uid);
  const matched=await autoMatch(); const rec=await R.hgetall('received:'+id)||{};
  try { const st = smsMatchState(rec, await openPaymentsOf(d.uid)); await logSmsOutcome(rec, st); } catch {}
  return { connected: true, stored: true, id, parsed:r, matched, matchedRef:rec.matched||'' };
}

// ---------- ছবি (QR/লোগো) Redis এ base64 হিসেবে ----------
async function saveImage(dataUrl) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) fail(422, 'Image must be PNG, JPG or WEBP', 'ছবি PNG/JPG/WEBP হতে হবে');
  if (m[2].length > 2.6e6) fail(413, 'Image is too large (max 1.8 MB)', 'ছবি খুব বড় (সর্বোচ্চ ১.৮ MB)');
  const id = rand(8); await R.hset('media:' + id, { type: m[1], data: m[2] }); return id;
}

// ---------- হ্যান্ডলার ----------
const body = async req => {
  if (req.body !== undefined && req.body !== null) { if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return Object.fromEntries(new URLSearchParams(req.body)); } } return req.body; }
  const chunks = []; for await (const c of req) chunks.push(c); const raw = Buffer.concat(chunks).toString(); if (!raw) return {};
  if ((req.headers['content-type'] || '').includes('json')) { try { return JSON.parse(raw); } catch { return {}; } }
  return Object.fromEntries(new URLSearchParams(raw));
};
const auth = req => { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? verify(h.slice(7)) : null; };
const needUser = req => { const a = auth(req); if (!a || !a.u) fail(401, 'Please log in', 'লগইন করুন');
  if (a.team || a.role) { const role = a.role || 'view'; const path = String(req.url || '');
    if (req.method !== 'GET') {
      if (role === 'view') fail(403, 'Team view-only access: changes are not allowed', 'টিম ভিউ-অনলি অ্যাক্সেস: কোনো পরিবর্তন করা যাবে না');
      if (role === 'cashier' && !/\/(payments(\?|$)|links\/quick|v14\/(repeat|cod-link|cod-quote|profit))/.test(path)) fail(403, 'Cashier role: payment link only — cashiers can only create payment links', 'ক্যাশিয়ার রোল: শুধু পেমেন্ট লিংক তৈরি করা যাবে');
      if (role === 'manager' && /\/(settings|account|billing|team|api-keys|gx\/settings|gx\/ip-whitelist|v13\/(staff-role|goal|standee)|v14\/(rotation|cod))/.test(path)) fail(403, 'Manager role: settings, billing and team changes are owner-only', 'ম্যানেজার রোল: সেটিংস, বিলিং ও টিম পরিবর্তন শুধু মালিকের');
    } }
  return a.u; };
const needAdmin = req => { const a = auth(req); if (!a || !a.a) fail(401, 'Admin login required', 'অ্যাডমিন লগইন লাগবে'); return a; };
async function throttle(req, name, max) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  const k = 'rl:' + name + ':' + ip; const n = await R.incr(k); if (n === 1) await R.expire(k, 600);
  if (n > max) fail(429, 'Too many attempts. Try again later.', 'অনেকবার চেষ্টা হয়েছে, একটু পরে আবার চেষ্টা করুন');
}
const DESIGN_RE = /^d([1-9]|10)$/;
const DESIGN_ORDER = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'd10'];
// মার্চেন্টের বাছাই করা ডিজাইনের তালিকা (ক্রমানুসারে)। কিছু না থাকলে d3।
function userDesigns(us) {
  const raw = String((us && us.designs) || '').split(',').filter(x => DESIGN_RE.test(x));
  const list = DESIGN_ORDER.filter(d => raw.includes(d));
  if (list.length) return list;
  return [us && DESIGN_RE.test(us.design || '') ? us.design : 'd3'];
}
// চেকআউট পেজ ডিজাইন (c1..c10) + ড্যাশবোর্ড থিম (t1..t10)
const CK_RE = /^c([1-9]|10)$/; const CK_ORDER = ['c1','c2','c3','c4','c5','c6','c7','c8','c9','c10'];
function userCheckoutDesigns(us){ const raw=String((us&&us.checkoutDesigns)||'').split(',').filter(x=>CK_RE.test(x)); const list=CK_ORDER.filter(d=>raw.includes(d)); return list.length?list:['c1']; }
const DASH_RE = /^t([1-9]|10)$/;
function dashThemeOf(us){ return us && DASH_RE.test(us.dashTheme||'') ? us.dashTheme : 't1'; }
// ইনভয়েস টেমপ্লেট (i1..i10) — প্ল্যান অনুযায়ী প্রথম Nটি আনলক (অ্যাডমিন বদলাতে পারে)
const INV_RE = /^i([1-9]|10)$/; const INV_ORDER = ['i1','i2','i3','i4','i5','i6','i7','i8','i9','i10'];
const INV_TPL_DEF = { trial:2, starter:5, pro:10, business:10 };
function invTplCounts(g){ g=g||{}; const out={}; for(const plan of Object.keys(INV_TPL_DEF)){ const key='invTpl'+plan[0].toUpperCase()+plan.slice(1); const raw=g[key]; let v=(raw===undefined||raw===null||raw==='')?INV_TPL_DEF[plan]:Number(raw); if(!isFinite(v)) v=INV_TPL_DEF[plan]; out[plan]=Math.min(10,Math.max(1,Math.floor(v))); } return out; }
function invTplAllowance(us,g){ const ps=planState(us,g); const counts=invTplCounts(g); return counts[ps.plan]||counts.trial; }
function userInvoiceTemplates(us,g){ const allow=g?invTplAllowance(us,g):10; const raw=String((us&&us.invoiceTemplates)||'').split(',').filter(x=>INV_RE.test(x)); const list=INV_ORDER.filter(d=>raw.includes(d)&&INV_ORDER.indexOf(d)<allow); return list.length?list:['i1']; }
const FRONTEND_BASE = () => String(ENV.FRONTEND_URL || 'https://kryopay.kesug.com').replace(/\/$/, '');
const origin = req => { const h = String((req && req.headers && req.headers.host) || ''); if (/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(h)) return 'http://' + h; return FRONTEND_BASE(); };
const apiOrigin = req => { const h = String((req && req.headers && req.headers.host) || ''); return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(h) ? 'http://' + h : 'https://' + h; };
// API create / dashboard create-এর সাধারণ ফিল্ড (snake_case + camelCase দুটোই)
function payOptsFromBody(B){ B = B || {};
  const successUrl = B.success_url || B.successUrl || B.return_url || B.returnUrl || '';
  return { successUrl, cancelUrl: B.cancel_url || B.cancelUrl || '', returnUrl: successUrl,
    metadata: B.metadata, customerEmail: B.customer_email || B.customerEmail || '',
    customerName: B.customer_name || B.customerName || '', customerPhone: B.customer_phone || B.customerPhone || '' }; }
const idemKeyOf = (req, B) => String((req.headers && req.headers['idempotency-key']) || (B && (B.idempotency_key || B.idempotencyKey)) || '').trim().slice(0, 200);
async function idemLookup(uid, key){ if (!key) return null;
  const ref = await R.get('idem:' + uid + ':' + sha(key)); if (!ref) return null;
  const pay = await R.hgetall('payment:' + ref);
  return (pay && String(pay.uid) === String(uid)) ? pay : null; }
async function idemStore(uid, key, ref){ if (key) { try { await R.set('idem:' + uid + ':' + sha(key), ref, 'EX', 7 * 86400); } catch {} } }

const pubProduct = pr => pr && ({id:pr.id,uid:pr.uid,name:pr.name||'',desc:pr.desc||'',price:Number(pr.price||0),stock:pr.stock===''||pr.stock===undefined?null:Number(pr.stock),image:pr.image?'/api/media/'+pr.image:'',enabled:pr.enabled!=='0',created:Number(pr.created||0)});
const pubOrder = o => o && ({id:o.id,uid:o.uid,productId:o.productId||'',productName:o.productName||'',qty:Number(o.qty||1),amount:Number(o.amount||0),status:o.status||'pending',paymentRef:o.paymentRef||'',customerName:o.customerName||'',customerPhone:o.customerPhone||'',customerEmail:o.customerEmail||'',created:Number(o.created||0),expiresAt:Number(o.expiresAt||0),retentionDays:30});
const pubWithdraw = w => w && ({id:w.id,uid:w.uid,amount:Number(w.amount||0),method:w.method||'',account:w.account||'',network:w.network||'',status:w.status||'pending',note:w.note||'',created:Number(w.created||0),updated:Number(w.updated||w.created||0)});
try { B7 = require('./batch7')({ R, fail, parseJ, money, rand }); } catch (e) { B7 = null; }
const FX = require('./features20')({ R, fail, parseJ, money, rand, getGlobal, planState, needUser, needAdmin,
  audit, pushNotif, pushActivity, pubPay, createPayment, methodsAll, toCsv });
let GX = null;
try { GX = require('./growth')({ R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit, pushNotif, pushActivity, pubPay, sendWebhook, sendTelegram, origin }); } catch (e) { GX = null; }
let F3 = null;
let D5 = null;
try { D5 = require('./digital5')({ R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit, pushNotif, createPayment, sendEmail, emailProviderSet, sendTelegram, origin, throttle, B7 }); } catch (e) { D5 = null; }
let F4 = null;
try { F4 = require('./features4')({ R, fail, parseJ, money, rand, getGlobal, planState, needUser, needAdmin, audit, pushNotif, pushActivity, pubPay, createPayment, origin, B7 }); } catch (e) { F4 = null; }
let S6 = null;
try { S6 = require('./sixth6')({ R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit, pushNotif, createPayment, sendEmail, emailProviderSet, sendTelegram, origin, throttle, B7 }); } catch (e) { S6 = null; }
try { F3 = require('./features3')({ R, fail, parseJ, money, rand, getGlobal, planState, needUser, needAdmin, audit, pushNotif, pushActivity, pubPay, createPayment, sendEmail, origin }); } catch (e) { F3 = null; }
let MOB = null;
let PM = null;
try { PM = require('./premium')({ R, fail, parseJ, money, rand, getGlobal, planState, needUser, needAdmin, audit, pushNotif, pushActivity, pubPay, createPayment, sendEmail, emailProviderSet, sendTelegram, sendWebhook, origin, throttle, B7, finalize, walletLedger, merchantMethods, sha, signUser, FRONTEND_BASE }); } catch (e) { PM = null; }
let PM2 = null;
try { PM2 = require('./premium2')({ R, fail, parseJ, money, rand, getGlobal, planState, needUser, needAdmin, audit, pushNotif, pubPay, createPayment, sendEmail, emailProviderSet, origin, throttle, B7, merchantMethods, qrSvg, sha, FRONTEND_BASE }); } catch (e) { PM2 = null; }
let DF = null;
try { DF = require('./diff')({ R, fail, parseJ, money, rand, getGlobal, planState, planPrices, needUser, needAdmin, audit, pushNotif, pubPay, createPayment, origin, throttle, B7, merchantMethods, qrSvg, sha, FRONTEND_BASE }); } catch (e) { DF = null; }
let SUB = null;
try { SUB = require('./subs')({ R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit, pushNotif, pubPay, createPayment, sendEmail, emailProviderSet, sendWebhook, origin, throttle, B7, sha, FRONTEND_BASE, apiAuth }); } catch (e) { SUB = null; }
let V7=null;
try { V7 = require('./v7')({ R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit, pushNotif, pushActivity, pubPay, createPayment, finalize, sendTelegram, origin, FRONTEND_BASE, sha, online, deviceByKey, VERSION }); } catch (e) { V7 = null; }
let V13=null;
try { V13 = require('./v13')({ R, fail, parseJ, money, rand, needUser, audit, pushNotif, qrSvg, FRONTEND_BASE, throttle }); } catch (e) { V13 = null; }
let V14=null;
try { V14 = require('./v14')({ R, fail, parseJ, money, needUser, audit, pushNotif, createPayment, merchantMethods, sendEmail, emailProviderSet, FRONTEND_BASE }); } catch (e) { V14 = null; }
try { MOB = require('./mobile')({ R, fail, parseJ, money, needUser, deviceByKey, pubPay, pubInvoice, createPayment, finalize, origin, planState, getGlobal, online, autoMatch, smsStates, pushActivity, userActivity, VERSION }); } catch (e) { MOB = null; }

// ---------- batch7: payment page builder, queues, cron ----------
async function processQueues(limit){
  const out={webhook:{tried:0,delivered:0},email:{tried:0,delivered:0},reminders:0};
  if(!B7) return out;
  try{ for(const item of await B7.dueItems('webhook', limit||10)){ out.webhook.tried++;
    const log=await sendWebhook(item.uid, item.url, { ...parseJ(item.payload,{}), _retry:true });
    if(log&&log.ok){ await B7.markDone('webhook',item.id); out.webhook.delivered++; }
    else await B7.markRetry('webhook',item.id,Number(item.attempts||0)+1,(log&&log.err)||('HTTP '+(log&&log.status))); } }catch{}
  try{ for(const item of await B7.dueItems('email', limit||10)){ out.email.tried++;
    let ok=false;
    if (ENV.RESEND_API_KEY && ENV.EMAIL_FROM) { try{ const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+ENV.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:ENV.EMAIL_FROM,to:[item.to],subject:item.subject,text:item.text})}); ok=r.ok; }catch{} }
    if(!ok && ENV.SMTP_HOST && (ENV.SMTP_FROM||ENV.EMAIL_FROM)) ok=await sendSmtp(item.to,item.subject,item.text);
    if(ok){ await B7.markDone('email',item.id); out.email.delivered++; }
    else await B7.markRetry('email',item.id,Number(item.attempts||0)+1,'send failed'); } }catch{}
  try{ out.reminders=await processReminders(); }catch{}
  try{ if(typeof GX!=='undefined'&&GX&&GX.processWebhookQueue) out.legacyWebhook=await GX.processWebhookQueue(limit||10); }catch{}
  try{ if(typeof GX!=='undefined'&&GX&&GX.processDue) await GX.processDue(); }catch{}
  try{ if(typeof PM!=='undefined'&&PM&&PM.processDunning) out.dunning=await PM.processDunning(); }catch{}
  try{ if(typeof SUB!=='undefined'&&SUB&&SUB.processSubs) out.subs=await SUB.processSubs(); }catch{}
  try{ await autoMatch(); }catch{}
  try{ if(typeof V7!=='undefined'&&V7&&V7.processDaily) out.dailyReport=await V7.processDaily(); }catch{}
  try{ await R.hset('b7:cron',{lastRun:Date.now(),lastResult:JSON.stringify(out).slice(0,300)}); }catch{}
  return out;
}
async function processReminders(){
  const ids=await R.smembers('reminders:all'); let sent=0;
  for(const id of ids){ const r=await R.hgetall('reminder:'+id); if(!r||r.sent==='1'||r.done==='1'||Number(r.at||0)>Date.now()) continue;
    const won=B7?await B7.casHashField('reminder:'+id,'sent',[''],{sent:'1',sentAt:Date.now()}):true; if(!won) continue;
    await pushNotif(r.uid,'reminder','Payment reminder','পেমেন্ট রিমাইন্ডার',String(r.note||'').slice(0,200));
    if(r.email&&emailProviderSet()) await sendEmail(r.email,'Payment reminder — '+SITE(),String(r.note||'Your payment is due.').slice(0,1000));
    sent++; }
  return sent;
}
const pubPage = pg => pg && ({ slug:pg.slug, title:pg.title||'', subtitle:pg.subtitle||'', logo:pg.logo||'', color:/^#[0-9a-f]{6}$/i.test(pg.color||'')?pg.color:'#0d9488', amounts:parseJ(pg.amounts,[]), allowCustom:pg.allowCustom!=='0', enabled:pg.enabled!=='0', url:FRONTEND_BASE()+'/pay/'+pg.slug });
async function handleB7(seg,m,B,req,q){
  const a0=seg[0],a1=seg[1]||'';
  if(a0==='cron'){ // Cron endpoint: GET /api/cron/process/<CRON_SECRET> (clean URL for cron-job.org) or /api/cron/process with Authorization: Bearer header; no Vercel Cron in vercel.json — Hobby plan blocks sub-daily crons. Secret is never logged or returned.
    if(ENV.CRON_SECRET){
      const ctEq=(a,b)=>crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(),crypto.createHash('sha256').update(String(b)).digest());
      const pathOk=a1==='process'&&seg.length===3&&ctEq(seg[2],ENV.CRON_SECRET);
      const headOk=ctEq(String(req.headers.authorization||''),'Bearer '+ENV.CRON_SECRET);
      if(!pathOk&&!headOk) fail(401,'Cron secret required','Cron secret লাগবে');
    }
    const r=await processQueues(20); return { body:{ ok:true, ...r, at:Date.now() } };
  }
  if(a0==='b7-public' && a1==='page'){
    const slug=String(seg[2]||'').toLowerCase().replace(/[^a-z0-9-]/g,'');
    const uid=await R.get('b7page:slug:'+slug); if(!uid) fail(404,'Payment page not found','পেমেন্ট পেজ পাওয়া যায়নি');
    const pg=await R.hgetall('b7page:'+uid); if(!pg||pg.enabled==='0') fail(404,'Payment page not found','পেমেন্ট পেজ পাওয়া যায়নি');
    const us=await R.hgetall('user:'+uid)||{};
    if(m==='GET') return { body:{ page:pubPage(pg), merchant:us.businessName||us.name||'', site:siteName(await getGlobal()) } };
    if(m==='POST' && seg[3]==='pay'){
      await throttle(req,'b7pay',30);
      const amounts=parseJ(pg.amounts,[]).map(Number).filter(x=>x>=1);
      let amount=Number(B.amount);
      if(pg.allowCustom==='0' && !amounts.includes(amount)) fail(422,'Choose one of the listed amounts','তালিকার একটি পরিমাণ বাছুন');
      if(!(amount>=1)) fail(422,'Enter a valid amount','সঠিক পরিমাণ দিন');
      const ref=await createPayment(uid,amount,String(B.note||pg.title||'Payment page').slice(0,200),'','',{customerName:String(B.name||'').slice(0,100),customerEmail:String(B.email||'').trim().toLowerCase().slice(0,100),customerPhone:String(B.phone||'').replace(/[^0-9+]/g,'').slice(0,15),source:'payment-page'});
      return { body:{ ok:true, ref, checkoutUrl:origin(req)+'/p/'+ref } };
    }
    return null;
  }
  if(a0==='b7'){
    const uid=needUser(req);
    if(a1==='page' && m==='GET'){ const pg=await R.hgetall('b7page:'+uid);
      if(pg) return { body:{ page:pubPage(pg) } };
      const us=await R.hgetall('user:'+uid)||{};
      return { body:{ page:{ slug:'', title:us.businessName||us.name||'Pay us', subtitle:'', logo:us.logo?'/api/media/'+us.logo:'', color:us.brandColor||'#0d9488', amounts:[100,250,500,1000], allowCustom:true, enabled:true, url:'' } } };
    }
    if(a1==='page' && m==='POST'){
      let slug=String(B.slug||'').toLowerCase().replace(/[^a-z0-9-]/g,'').replace(/^-+|-+$/g,'').slice(0,40);
      if(slug.length<3) fail(422,'Slug must be at least 3 characters (a-z, 0-9, -)','Slug কমপক্ষে ৩ অক্ষর (a-z, 0-9, -)');
      const old=await R.hgetall('b7page:'+uid);
      const owner=await R.get('b7page:slug:'+slug);
      if(owner&&String(owner)!==String(uid)) fail(409,'This slug is taken. Choose another.','এই slug অন্য কেউ নিয়েছে। অন্য slug বাছুন।');
      if(old&&old.slug&&old.slug!==slug) await R.del('b7page:slug:'+old.slug);
      const amounts=(Array.isArray(B.amounts)?B.amounts:String(B.amounts||'').split(',')).map(x=>money(Number(x))).filter(x=>x>=1&&x<=500000).slice(0,8);
      const pg={ uid:String(uid), slug, title:String(B.title||'Pay us').slice(0,100), subtitle:String(B.subtitle||'').slice(0,200),
        logo:/^(https?:\/\/|\/api\/media\/)/.test(String(B.logo||''))?String(B.logo).slice(0,300):'',
        color:/^#[0-9a-f]{6}$/i.test(B.color||'')?B.color:'#0d9488', amounts:JSON.stringify(amounts),
        allowCustom:B.allowCustom===false||B.allowCustom==='0'?'0':'1', enabled:B.enabled===false||B.enabled==='0'?'0':'1', updated:Date.now() };
      await R.hset('b7page:'+uid,pg); await R.set('b7page:slug:'+slug,String(uid));
      return { body:{ ok:true, page:pubPage(pg) } };
    }
    if(a1==='queues' && m==='GET'){
      const stats=async name=>{ const ids=await R.zrange('b7q:'+name+':all',0,199); const items=(await R.hgetallMany(ids.map(i=>'b7q:'+name+':'+i))).filter(Boolean);
        return { pending:items.filter(x=>x.status==='pending').length, dead:items.filter(x=>x.status==='dead').length,
          recent:items.slice(-10).reverse().map(x=>({id:x.id,status:x.status,attempts:Number(x.attempts||0),ref:x.ref||'',to:x.to||'',url:x.url||'',lastError:x.lastError||'',nextAt:Number(x.nextAt||0),created:Number(x.created||0)})) }; };
      const cron=await R.hgetall('b7:cron')||{};
      return { body:{ webhook:await stats('webhook'), email:await stats('email'), cron:{ lastRun:Number(cron.lastRun||0), nextHint:'Lazy processing on activity, Process now, or free external cron (cron-job.org) hitting /api/cron/process' } } };
    }
    if(a1==='queues' && seg[2]==='process' && m==='POST'){ const r=await processQueues(20); return { body:{ ok:true, ...r } }; }
    if(a1==='downloads' && m==='GET') return { body:{ items:[
      { name:'Kryo Pay for WooCommerce', desc:'WordPress/WooCommerce payment gateway plugin (zip)', url:'/downloads/kryopay-woocommerce.zip' },
      { name:'Kryo Pay SDK (JS + PHP + Embed)', desc:'Developer SDK and embed checkout button (zip)', url:'/downloads/kryopay-sdk.zip' },
      { name:'Kryo Pay SMS App (Android APK)', desc:'SMS auto-match app v3.4', url:'/assets/app/kryopay-app-v3.4.apk' } ] } };
  }
  return null;
}

async function route(req) {
  const u = new URL(req.url, 'http://x');
  const q = Object.fromEntries(u.searchParams);
  // Vercel rewrite (/api/:path* -> /api/index?__path=:path*) পথ query-তে পাঠায়;
  // সরাসরি /api/... অনুরোধে পথ pathname-এ থাকে। দুটোই চলবে (local dev সহ)।
  const rawPath = q.__path !== undefined ? String(q.__path) : u.pathname.replace(/^\/api\/?/, '');
  delete q.__path;
  const seg = rawPath.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } }).map(s => s.replace(/\.php$/, ''));
  const m = req.method; const a0 = seg[0] || '', a1 = seg[1] || '';
  // v8: /api/health FIRST — before body parse, session-revocation gate and every
  // module delegation, so nothing can shadow it or fail before version is
  // returned. DB/global failures degrade fields, never drop `version`.
  if (a0 === 'health' && m === 'GET') {
    try { FX.maybeAutoBackup().catch(() => {}); } catch {}
    (async () => { try { const c = await R.hgetall('b7:cron') || {}; if (Date.now() - Number(c.lastRun || 0) > 5 * 60000) await processQueues(10); } catch {} })();
    let g = { ...GLOBAL_DEF }, databaseOk = true;
    try { g = await getGlobal(); } catch { databaseOk = false; }
    return { body: { ok: true, version: VERSION, serverVersion: VERSION, site: siteName(g), maintenance: maintenanceLive(g), featureFlags: featureFlags(g), registrationOpen: g.registrationOpen !== '0', banglaQrSet: !!g.banglaQr, databaseConfigured: R.configured() || ENV.LOCAL_TEST === '1', databaseOk, adminPasswordSet: !!ENV.ADMIN_PASSWORD, emailProviderSet: emailProviderSet(), emailVerification: emailVerificationOn(), totpSet: !!ENV.ADMIN_TOTP_SECRET } };
  }
  const B = (m === 'POST' || m === 'PUT') ? await body(req) : {};
  // session revocation gate: suspended/deleted/tokenVersion/team-removed হলে পুরনো token চলবে না
  { const a = auth(req);
    if (a && a.u && !a.impersonate) { const us0 = await R.hgetall('user:' + a.u);
      if (!us0 || us0.deleted === '1') fail(401, 'Session ended. Please log in again.', 'সেশন শেষ। আবার লগইন করুন।');
      if (a.sv !== undefined && String(a.sv) !== String(us0.tokenVersion || '1')) fail(401, 'Session ended. Please log in again.', 'সেশন শেষ। আবার লগইন করুন।');
      if (us0.suspended === '1' && a0 !== 'me') fail(403, 'Your account is suspended. Contact support.', 'আপনার অ্যাকাউন্ট স্থগিত করা হয়েছে। সাপোর্টে যোগাযোগ করুন।');
      if (a.team) { const tm = await R.hgetall('teammember:' + a.u + ':' + a.team); if (!tm) fail(401, 'Team access was removed. Please log in again.', 'টিম অ্যাক্সেস সরিয়ে দেওয়া হয়েছে। আবার লগইন করুন।'); }
    }
    if (a && a.a && a.email) { const acct = await R.hgetall('adminacct:' + a.email); if (!acct || acct.deleted === '1') fail(401, 'Admin session ended.', 'অ্যাডমিন সেশন শেষ।'); }
  }
  if (B7 && (a0 === 'b7' || a0 === 'b7-public' || a0 === 'cron')) { const r = await handleB7(seg, m, B, req, q); if (r) return r; }
  if (PM && (a0 === 'prem' || a0 === 'prem-public' || a0 === 'prem-admin')) { const r = await PM.handle(seg, m, B, req, q); if (r) return r; }
  if (PM2 && (a0 === 'prem2' || a0 === 'prem2-public')) { const r = await PM2.handle(seg, m, B, req, q); if (r) return r; }
  if (DF && (a0 === 'diff' || a0 === 'diff-public')) { const r = await DF.handle(seg, m, B, req, q); if (r) return r; }
  if (SUB && (a0 === 'subs' || a0 === 'subs-public')) { const r = await SUB.handle(seg, m, B, req, q); if (r) return r; }
  if (['fx', 'fx-admin', 'track', 'recurring-pay'].includes(a0)) {
    const fxr = await FX.handle(seg, m, B, req, q);
    if (fxr) return fxr;
  }
  if (GX && (a0 === 'gx' || a0 === 'gx-admin' || a0 === 'gx-public')) { const r = await GX.handle(seg, m, B, req, q); if (r) return r; }
  if (F4 && (a0 === 'f4' || a0 === 'f4-admin' || a0 === 'f4-public')) { const r = await F4.handle(seg, m, B, req, q); if (r) return r; }
  if (F3 && (a0 === 'f3' || a0 === 'f3-admin' || a0 === 'f3-public')) { const r = await F3.handle(req, seg, B, q); if (r) return r; }
  if (D5 && (a0 === 'd5' || a0 === 'd5-admin' || a0 === 'd5-public')) { const r = await D5.handle(seg, m, B, req, q); if (r) return r; }
  if (S6 && (a0 === 's6' || a0 === 's6-admin' || a0 === 's6-public')) { const r = await S6.handle(seg, m, B, req, q); if (r) return r; }
  if (V7 && (a0 === 'v7' || a0 === 'v7-public' || a0 === 'v7-admin')) { const r = await V7.handle(seg, m, B, req, q); if (r) return r; }
  if (V13 && (a0 === 'v13' || a0 === 'v13-public')) { const r = await V13.handle(seg, m, B, req, q); if (r) return r; }
  if (V14 && a0 === 'v14') { const r = await V14.handle(seg, m, B, req, q); if (r) return r; }
  if (MOB && a0 === 'mobile') { const r = await MOB.handle(seg, m, B, req, q); if (r) return r; }

  if (a0 === 'config' && m === 'GET') { const g = await getGlobal(); const cfgMethods = (await methodsAll()).filter(x => x.enabled === '1').map(x => ({ key: x.key, name: x.name, logo: x.logo, color: x.color, kind: methodKind(x.key, x.mtype), enabled: true })); return { body: { site: siteName(g), planLimits: planLimits(g), stats: { merchants: g.statsMerchants || '', processed: g.statsProcessed || '' }, methods: cfgMethods, supportWhatsapp: g.supportWhatsapp, supportTelegram: g.supportTelegram, supportEmail: /todo|your-domain|example\.com/i.test(g.supportEmail || '') ? '' : g.supportEmail, maintenance: maintenanceLive(g), featureFlags: featureFlags(g), registrationOpen: g.registrationOpen !== '0' && featureFlags(g).registration, trialDays: Number(g.trialDays) || 3, cryptoRate: Number(g.cryptoRate)||120, prices: planPrices(g), announcement: announcementLive(g) ? g.announcement : '', announcementEn: announcementLive(g) ? g.announcementEn : '', referralDays: Number(g.referralDays) || 3, affiliateTerms: g.affiliateTerms || '', affiliateTermsBn: g.affiliateTermsBn || '', addFundTutorialUrl: g.addFundTutorialUrl || '', tutorialVideos: tutorialList(g), usdRate: usdRateOf(g), coinRates: parseJ(g.coinRates,{}), coins: COINS.map(c=>({symbol:c[0],name:c[1],networks:c[2]})), referralCommission: referralRates(g), methodsCount: cfgMethods.length, recvLimits: recvLimitsAll(g), invoiceTemplateCounts: invTplCounts(g), content: { homeTitle: g.contentHomeTitle, homeTitleBn: g.contentHomeTitleBn, homeSub: g.contentHomeSub, homeSubBn: g.contentHomeSubBn, faq: g.contentFaq, pricingNote: g.contentPricingNote, pricingNoteBn: g.contentPricingNoteBn, contentHomeTitle: g.contentHomeTitle, contentHomeTitleBn: g.contentHomeTitleBn, contentHomeSub: g.contentHomeSub, contentHomeSubBn: g.contentHomeSubBn, contentFaq: g.contentFaq, contentPricingNote: g.contentPricingNote, contentPricingNoteBn: g.contentPricingNoteBn } } }; }
  if (a0 === 'demo' && m === 'GET') { // ডেমো চেকআউট: কোনো DB লেখা নয়, স্থির ডেমো ডেটা
    const g = await getGlobal();
    const methods = DEFAULTS.filter(d => d[3] === 1).map(d => { const kind = methodKind(d[0], QR_KEYS.includes(d[0]) ? 'Bangla QR' : 'Personal');
      return { key: d[0], name: d[1], logo: 'assets/logos/' + d[0] + '.' + d[4], color: d[2], kind, enabled: true, configured: true,
        number: kind === 'qr' ? '' : kind === 'crypto' ? 'DEMO-UID-123456' : '01700000000',
        address: kind === 'crypto' ? 'DEMO-UID-123456' : '', network: kind === 'crypto' ? 'Demo Network' : '', asset: '', note: '',
        mtype: QR_KEYS.includes(d[0]) ? 'Bangla QR' : 'Personal', qr: '', needsBanglaQr: false,
        cryptoRisk: kind === 'crypto' ? CRYPTO_RISK_EN : '', cryptoRiskBn: kind === 'crypto' ? CRYPTO_RISK_BN : '',
        steps: defSteps(d[0], 'bn', QR_KEYS.includes(d[0]) ? 'Bangla QR' : 'Personal').replace(/\{network\}/g, 'Demo Network'),
        stepsEn: defSteps(d[0], 'en', QR_KEYS.includes(d[0]) ? 'Bangla QR' : 'Personal').replace(/\{network\}/g, 'Demo Network') }; });
    return { body: { demo: true, ref: 'DEMO', amount: 250, currency: 'BDT', status: 'created', merchant: 'Demo Merchant', site: siteName(g), methods } };
  }
  if (a0 === 'contact' && m === 'POST') {
    await throttle(req, 'contact', 10);
    const name = String(B.name || '').trim().slice(0, 100), email = String(B.email || '').trim().toLowerCase(), msg = String(B.message || '').trim().slice(0, 2000);
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || msg.length < 5) fail(422, 'Enter your name, a valid email and a message', 'নাম, সঠিক ইমেইল ও বার্তা দিন');
    const id = await R.incr('seq:contact');
    await R.hset('contact:' + id, { id, name, email, subject: String(B.subject || '').slice(0, 150), message: msg, status: 'new', created: Date.now() });
    await R.lpush('contacts:all', id); await R.ltrim('contacts:all', 0, 199);
    return { body: { ok: true } };
  }
  // --- SMS webhook (pairing code / device key দিয়ে) ---
  if (a0 === 'sms' && a1 === 'webhook' && m === 'POST') {
    if (B.pairingCode) await throttle(req, 'pairhook', 20);
    let d = await deviceByKey(req.headers['x-device-key'] || B.key || '');
    if (!d && B.pairingCode) { const did = await R.get('pair:' + String(B.pairingCode).replace(/\D/g, '')); if (did) { d = await R.hgetall('device:' + did); if (d) { const u = await R.hgetall('user:' + d.uid); d.uname = u ? u.name : ''; } } }
    if (!d) fail(401, 'Invalid device key or pairing code', 'ডিভাইস key বা pairing code সঠিক নয়');
    const owner = await R.hgetall('user:' + d.uid) || {};
    const from = B.from || B.senderNumber || B.sender || B.address || B.originator || '';
    if (d.smsPaused === '1') { try { const last = Number(d.pausedLogAt || 0); if (Date.now() - last > 3600000) { await R.hset('device:' + d.id, { pausedLogAt: Date.now() }); await pushActivity('sms-paused-skip', (d.name || 'device') + ' · SMS skipped (paused)', d.uid); } } catch {} return { body: { connected: true, ignored: true, paused: true, code:'paused', reason: 'SMS forwarding paused from mobile app', reasonBn:'অ্যাপে SMS ফরওয়ার্ডিং বন্ধ (paused) আছে' } }; }
    if (!senderAllowed(await allSmsSenders(d.uid, owner), from)) return { body: { connected: true, ignored: true, code:'sender-filter', reason: 'sender not in merchant SMS sender list', reasonBn:'Sender তালিকায় নেই — অ্যাপে sender নাম যোগ করুন' } };
    return { body: await storeSms(d, B.message || B.text || B.body || '') };
  }
  // --- ডিভাইস (SMS অ্যাপ) ---
  if (a0 === 'device_connect') {
    const d = await deviceByKey(req.headers['x-device-key'] || B.key || q.key);
    if (!d) fail(401, 'Invalid API key', 'API key সঠিক নয়');
    return { body: { connected: true, device: d.name, account: d.uname, site: SITE() } };
  }
  if (a0 === 'device_sms') {
    const d = await deviceByKey(req.headers['x-device-key'] || B.key || q.key);
    if (!d) fail(401, 'Invalid API key', 'API key সঠিক নয়');
    const owner = await R.hgetall('user:' + d.uid) || {};
    const from = B.from || B.senderNumber || B.sender || B.address || B.originator || q.from || '';
    if (d.smsPaused === '1') { try { const last = Number(d.pausedLogAt || 0); if (Date.now() - last > 3600000) { await R.hset('device:' + d.id, { pausedLogAt: Date.now() }); await pushActivity('sms-paused-skip', (d.name || 'device') + ' · SMS skipped (paused)', d.uid); } } catch {} return { body: { connected: true, ignored: true, paused: true, code:'paused', reason: 'SMS forwarding paused from mobile app', reasonBn:'অ্যাপে SMS ফরওয়ার্ডিং বন্ধ (paused) আছে' } }; }
    if (!senderAllowed(await allSmsSenders(d.uid, owner), from)) return { body: { connected: true, ignored: true, code:'sender-filter', reason: 'sender not in merchant SMS sender list', reasonBn:'Sender তালিকায় নেই — অ্যাপে sender নাম যোগ করুন' } };
    return { body: await storeSms(d, B.message || B.text || B.body || '') };
  }
  // --- মার্চেন্ট API (X-API-Key) ---
  if (a0 === 'sms' && a1 === 'verify' && m === 'POST') {
    const rawKey = String(req.headers['x-api-key'] || B.api_key || B.apiKey || '');
    const ak = await apiAuth(rawKey); if (!ak) fail(401, 'Invalid API key', 'API key সঠিক নয়'); const uid = ak.uid; if (GX) await GX.ipAllowed(uid, req);
    const rlKey = 'rl:apikey:' + sha(rawKey) + ':' + Math.floor(Date.now() / 60000);
    const rlN = await R.incr(rlKey); if (rlN === 1) await R.expire(rlKey, 70);
    const rlLim = F3 ? (await F3.rateLimitFor(uid)).perMinute : 60;
    if (rlLim > 0 && rlN > rlLim) { const e = new HttpError(429, 'Rate limit exceeded: ' + rlLim + ' requests per minute per API key (plan limit). Try again in a minute.', 'Rate limit শেষ: প্রতি API key-তে মিনিটে ' + rlLim + 'টি অনুরোধ (প্ল্যান সীমা)। এক মিনিট পর আবার চেষ্টা করুন।'); e.code = 'RATE_LIMITED'; throw e; }
    const p = await loadPay(B.payment_id || B.paymentId || B.ref || B.id);
    if (String(p.uid) !== String(uid) || (ak.storeId && String(p.storeId) !== String(ak.storeId))) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    const trx = String(B.trx_id || B.trxId || B.trx || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (!/^[A-Z0-9]{6,20}$/.test(trx)) fail(422, 'Enter a valid trx_id', 'সঠিক trx_id দিন');
    if (p.status === 'paid') return { body: { ...pubPay(p), verified: true, paid: true, matched: p.trx === trx } };
    if (!['created', 'verifying'].includes(p.status)) return { body: { ...pubPay(p), verified: false, paid: false, matched: false } };
    if (V14) await V14.assertTrxFree(p.uid, trx, p.ref); // v14 TrxID shield
    await R.hset('payment:' + p.ref, { trx, status: 'verifying' }); await R.sadd('pending', p.ref);
    await checkDupTrx({ ...p, trx });
    await autoMatch();
    const p2 = await R.hgetall('payment:' + p.ref) || p;
    return { body: { ...pubPay(p2), verified: p2.status === 'paid', paid: p2.status === 'paid', matched: p2.status === 'paid' && p2.trx === trx } };
  }
  if (a0 === 'create' && m === 'POST') {
    const ak = await apiAuth(req.headers['x-api-key'] || ''); if (!ak) fail(401, 'Invalid API key', 'API key সঠিক নয়'); if (ak.scopes && ak.scopes.length && !ak.scopes.includes('payments:create')) fail(403, 'This API key does not have payments:create scope', 'এই API key-তে payments:create scope নেই'); const uid = ak.uid; if (GX) await GX.ipAllowed(uid, req);
    const idemKey = idemKeyOf(req, B);
    const prev = await idemLookup(uid, idemKey);
    if (prev) return { body: { ref: prev.ref, status: prev.status, amount: Number(prev.amount), discount: Number(prev.discount || 0), checkout_url: origin(req) + '/p/' + prev.ref, checkoutUrl: origin(req) + '/p/' + prev.ref, idempotent: true, successUrl: prev.successUrl || prev.returnUrl || '', cancelUrl: prev.cancelUrl || '', customerEmail: prev.customerEmail || '', metadata: parseMetadata(prev.metadata) } };
    let storeId = B.store_id || B.storeId || ''; if (ak.storeId) { if (storeId && String(storeId)!==String(ak.storeId)) fail(403,'This API key is for a different store','এই API key অন্য স্টোরের জন্য'); storeId = ak.storeId; } if (storeId) await loadStore(uid, storeId);
    const invoiceRef = B.invoice_ref || B.invoiceRef || '';
    if (invoiceRef) { const inv = await R.hgetall('invoice:' + String(invoiceRef).replace(/[^A-Z0-9]/gi, '')); if (!inv || String(inv.uid) !== String(uid)) fail(404, 'Invoice not found', 'ইনভয়েস পাওয়া যায়নি'); }
    const cp = await resolveUserCoupon(uid, B.coupon, B.amount);
    const po = payOptsFromBody(B);
    const ref = await createPayment(uid, cp.total, B.note, B.callback_url || B.callbackUrl || B.callback || '', po.returnUrl, { storeId, invoiceRef, coupon: cp.code, discount: cp.discount, ...po });
    await idemStore(uid, idemKey, ref);
    const created = await R.hgetall('payment:' + ref) || {};
    return { body: { ref, status: 'created', amount: cp.total, discount: cp.discount, checkout_url: origin(req) + '/p/' + ref, checkoutUrl: origin(req) + '/p/' + ref, successUrl: created.successUrl || '', cancelUrl: created.cancelUrl || '', customerEmail: created.customerEmail || '', metadata: parseMetadata(created.metadata) } };
  }
  if (a0 === 'verify' && m === 'GET') { // মার্চেন্ট API: পেমেন্ট যাচাই (X-API-Key আবশ্যক)
    const ak = await apiAuth(req.headers['x-api-key'] || ''); if (!ak) fail(401, 'Invalid API key', 'API key সঠিক নয়'); const uid = ak.uid;
    const p = await loadPay(q.ref); if (String(uid) !== String(p.uid) || (ak.storeId && String(p.storeId)!==String(ak.storeId))) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    return { body: { ...pubPay(p), verified: p.status === 'paid', paid: p.status === 'paid' } };
  }
  if (a0 === 'status') {
    const key = req.headers['x-api-key']; const p = await loadPay(q.ref);
    if (key) { const ak = await apiAuth(key); if (!ak) fail(401, 'Invalid API key', 'API key সঠিক নয়'); if (String(ak.uid) !== String(p.uid) || (ak.storeId && String(p.storeId)!==String(ak.storeId))) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি'); return { body: pubPay(p) }; }
    return { body: { status: p.status } };
  }
  // --- গ্রাহকের চেকআউট (লগইন ছাড়া) ---
  if (a0 === 'methods' && m === 'GET') {
    const g = await getGlobal();
    if (q.ref) { const p0 = await loadPay(q.ref); let _mms = await merchantMethods(p0.uid, p0.storeId, Number(p0.payAmount||p0.amount)); if (GX) await GX.annotateMethods(p0.uid, _mms); _mms = _mms.filter(x => x.configured || (x.limitReached && (x.number || x.qr || (x.coins||[]).some(c=>c.configured)))); return { body: { methods: _mms, site: siteName(g) } }; }
    return { body: { methods: [], site: siteName(g), note: 'Checkout methods need a payment ref; only merchant-configured methods are shown.' } }; // v9: no merchant = no methods
  }
  if (a0 === 'payment' && !a1 && m === 'GET') {
    const p = await loadPay(q.ref); const us = await R.hgetall('user:' + p.uid) || {};
    const mms = await FX.annotateMethods(p.uid, await merchantMethods(p.uid, p.storeId, Number(p.payAmount||p.amount)), Number(p.payAmount||p.amount)); if (GX) await GX.annotateMethods(p.uid, mms);
    if (p.receiverNumber) { const mm0 = mms.find(x => x.key === p.method); if (mm0 && mm0.kind !== 'crypto') { mm0.number = p.receiverNumber; mm0.selectedNumber = p.receiverNumber; if (mm0.accountNumber) mm0.accountNumber = p.receiverNumber; } }
    let storeName = '', storeObj=null; if (p.storeId) { const st = await R.hgetall('store:' + p.storeId); if (st && st.deleted !== '1') { storeName = st.businessName || st.name || ''; storeObj=(()=>{const x=pubStore(st); delete x.wallets; delete x.smsSenders; delete x.apiKeyMasked; delete x.apiKeyLast4; delete x.hasApiKey; delete x.uid; return x;})(); } }
    const sel = mms.find(x => x.key === p.method);
    const payload = sel && sel.number && sel.kind !== 'crypto' ? (sel.name + ' ' + sel.number.replace(/\D/g, '') + ' Amount ' + Number(p.payAmount||p.amount).toFixed(2) + ' BDT Ref ' + p.ref) : '';
    const g = await getGlobal();
    return { body: { ...pubPayPublic(p), design: DESIGN_RE.test(p.design || '') ? p.design : (sel && DESIGN_RE.test(sel.design||'') ? sel.design : userDesigns(us)[0]), merchant: storeName || us.businessName || us.name || '', merchantLogo: (storeObj&&storeObj.logo) || (us.logo ? '/api/media/' + us.logo : ''), store: storeObj, supportWhatsapp:(storeObj&&storeObj.whatsapp)||us.supportWhatsapp||'', supportContact:us.supportContact||us.supportEmail||(storeObj&&storeObj.supportEmail)||'', supportEmail:(storeObj&&storeObj.supportEmail)||us.supportEmail||us.supportContact||'', merchantSupport:{whatsapp:(storeObj&&storeObj.whatsapp)||us.supportWhatsapp||'',contact:us.supportContact||us.supportEmail||'',email:us.supportEmail||''}, brandColor: /^#[0-9a-f]{6}$/i.test(us.brandColor || '') ? us.brandColor : '', checkoutDesign: CK_RE.test(p.checkoutDesign||'') ? p.checkoutDesign : userCheckoutDesigns(us)[0], checkoutDesigns: userCheckoutDesigns(us), site: siteName(g), methods: mms.filter(x => x.configured || (x.limitReached && (x.number || x.qr || (x.coins||[]).some(c=>c.configured)))), qrPayload: payload, qrSvg: sel && !sel.qr && sel.mtype !== 'Bangla QR' ? qrSvg(payload) : '',
      failover: (sel && (sel.limitReached || sel.limitWarning === 'full')) ? mms.filter(x => x.configured && x.key !== p.method && !x.limitReached).sort((a,b)=>(b.routeScore||0)-(a.routeScore||0)).slice(0,3).map(x=>({key:x.key,name:x.name,routeScore:x.routeScore||0})) : [],
      escrowProtected: !!(PM2 && PM2.isProtected && await PM2.isProtected(p.ref).catch(()=>false)),
      protectionBadge: !!(PM2 && PM2.isProtected && await PM2.isProtected(p.ref).catch(()=>false)) } };
  }
  if (a0 === 'payment' && a1 === 'cancel' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status !== 'created') fail(409, 'This payment cannot be cancelled now', 'এই পেমেন্ট এখন বাতিল করা যাবে না');
    await R.hset('payment:' + p.ref, { status: 'cancelled' }); return { body: { ok: true, status: 'cancelled' } };
  }
  if (a0 === 'payment' && a1 === 'method' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status === 'expired') fail(410, 'This payment link has expired. Ask the merchant for a new link.', 'এই পেমেন্ট লিংকের মেয়াদ শেষ। মার্চেন্টের কাছে নতুন লিংক চান।'); if (p.status !== 'created') fail(409, 'Payment already submitted', 'পেমেন্ট ইতিমধ্যে জমা হয়েছে');
    if (false) fail(410, 'This payment link has expired. Ask the merchant for a new link.', 'এই পেমেন্ট লিংকের মেয়াদ শেষ। মার্চেন্টের কাছে নতুন লিংক চান।');
    const me = (await merchantMethods(p.uid, p.storeId, Number(p.baseAmount||p.amount))).find(x => x.key === B.method); if (!me) fail(422, 'Choose a payment method', 'একটি পেমেন্ট মাধ্যম বাছাই করুন');
    if (!me.configured && me.needsBanglaQr) fail(422, 'Bangla QR is not uploaded yet. Please choose another method or contact the merchant. (Admin/Merchant: upload one Bangla QR image in Method settings / Settings — the same QR works for all MFS.)', 'Bangla QR এখনো আপলোড করা হয়নি। অন্য মাধ্যম বাছুন অথবা মার্চেন্টের সাথে যোগাযোগ করুন। (অ্যাডমিন/মার্চেন্ট: মাধ্যম সেটিংস / সেটিংস থেকে একটি Bangla QR ছবি আপলোড করুন — একই QR সব MFS-এ চলবে।)');
    if (!me.configured && me.limitReached) fail(422, (me.limitNote && me.limitNote.en) || (me.name + ' receive limit is full. Please choose another payment method.'), (me.limitNote && me.limitNote.bn) || (me.name + '-এর গ্রহণ সীমা পূর্ণ। অন্য পেমেন্ট মাধ্যম বাছুন।'));
    if (!me.configured) fail(422, me.name + ' is not set up by this merchant yet. Please choose another method or contact the merchant. (Merchant: add your ' + me.name + ' number in Dashboard > Settings > Wallet numbers.)', 'এই মার্চেন্ট এখনো ' + me.name + ' সেট করেননি। অন্য মাধ্যম বাছুন অথবা মার্চেন্টের সাথে যোগাযোগ করুন। (মার্চেন্ট: ড্যাশবোর্ড > সেটিংস > ওয়ালেট নম্বরে আপনার ' + me.name + ' নম্বর বসান।)');
    const base=Number(p.baseAmount||p.amount); const feePercent=Number(me.feePercent||0); const feeFlat=Number(me.feeFlat||0); const feeType=me.feeType==='flat'?'flat':'percent'; const feeAmount=money(feeType==='flat'?feeFlat:base*feePercent/100);
    const mode=normVerifyMode(me.verifyMode,p.verifyMode||'sender'); let suffix=0;
    if(mode==='unique'){ const refs=await R.zrevrange('user:'+p.uid+':payments',0,199); const others=(await R.hgetallMany(refs.map(r=>'payment:'+r))).filter(x=>x&&x.ref!==p.ref&&['created','verifying'].includes(x.status));
      const used=new Set(others.map(x=>Number(x.payAmount||x.amount).toFixed(2)));
      for(let i=1;i<=99;i++){ const cand=money(base+(me.feeBearer==='customer'?feeAmount:0)+i/100); if(!used.has(cand.toFixed(2))){ suffix=i/100; break; } }
      if(!suffix) suffix=0.99; }
    const payAmount=money(base+(me.feeBearer==='customer'?feeAmount:0)+suffix);
    let coinInfo=null;
    if(me.key==='cryptocoin'){ const sym=String(B.coin||B.cryptoCoin||'USDT').toUpperCase(); coinInfo=(me.coins||[]).find(c=>c.symbol===sym);
      if(!coinInfo||!coinInfo.configured) fail(422,'Choose a coin the merchant has set up','মার্চেন্ট সেট করেছেন এমন কয়েন বাছুন');
      if(B.network&&!coinInfo.networks.includes(B.network)) fail(422,'Choose a valid network for '+sym,sym+'-এর জন্য সঠিক নেটওয়ার্ক বাছুন');
      if(!(Number(coinInfo.rate)>0)) fail(422,'Rate for '+sym+' is not set by merchant/admin yet. Choose another coin or contact the merchant.',sym+'-এর রেট মার্চেন্ট/অ্যাডমিন এখনো সেট করেননি। অন্য কয়েন বাছুন অথবা মার্চেন্টের সাথে যোগাযোগ করুন।'); }
    // লিমিট পূর্ণ হলেও মাধ্যম বন্ধ/লুকানো নয় — সতর্কতা দেখিয়ে চলবে, মার্চেন্টকে reminder যাবে
    if (me.limitWarning) notifyLimitAlerts(p.uid).catch(()=>{});
    let receiverNumber = me.selectedNumber || me.number || '';
    if (me.numbers && me.numbers.length > 1) { // v14 smart rotation
      const _owner = await R.hgetall('user:' + p.uid) || {};
      const _rs = V14 ? V14.rotationSettings(_owner) : { enabled:true, strategy:'least-used', softPercent:90 };
      if (_rs.enabled) {
        const _n = _rs.strategy === 'round-robin' ? await R.incr('rot:num:' + p.uid + ':' + me.key) : 0;
        const _picked = V14 ? V14.pickRotated(me.numbers, _rs, _n - 1) : null;
        if (_picked) receiverNumber = _picked.number;
      } }
    const cryptoRateVal=coinInfo?Number(coinInfo.rate):(isCryptoKey(me.key)?Number(me.cryptoRate||120):0);
    const cryptoAmt=coinInfo?Math.round((payAmount/cryptoRateVal)*10**coinInfo.decimals)/10**coinInfo.decimals:(isCryptoKey(me.key)?Math.round((payAmount/cryptoRateVal)*1e6)/1e6:0);
    const upd={method:me.key,receiverNumber,cryptoRate:cryptoRateVal,usdtAmount:coinInfo&&coinInfo.symbol!=='USDT'?0:cryptoAmt,cryptoCoin:coinInfo?coinInfo.symbol:(isCryptoKey(me.key)?'USDT':''),cryptoAmount:cryptoAmt,cryptoAddress:coinInfo?validCryptoDest(coinInfo.address):validCryptoDest(me.address||me.number||''),cryptoNetwork:coinInfo?(B.network||coinInfo.network):(me.network||''),verifyMode:mode,feePercent,feeFlat,feeType,feeAmount,feeBearer:me.feeBearer||'customer',uniqueSuffix:suffix,payAmount,baseAmount:base,amount:base};
    const fxLim = await FX.limitCheck(p.uid, me.key, me.name, me.mtype, receiverNumber, payAmount, { day: me.limitDay, month: me.limitMonth });
    await R.hset('payment:' + p.ref, upd); return { body: { ok: true, ...upd, amount:base, totalAmount:payAmount, limitWarning: fxLim.warning || null, receiveLimit: fxLim.limits || null } };
  }
  if (a0 === 'payment' && a1 === 'submit' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status === 'expired') fail(410, 'This payment link has expired. Ask the merchant for a new link.', 'এই পেমেন্ট লিংকের মেয়াদ শেষ। মার্চেন্টের কাছে নতুন লিংক চান।'); if (p.status !== 'created' || !p.method) fail(409, 'Payment cannot be submitted. Choose a method first.', 'পেমেন্ট জমা দেওয়া যাবে না। আগে মাধ্যম বাছাই করুন।');
    let snd, trx;
    if (isCryptoKey(p.method)) { // ক্রিপ্টো: sender ঐচ্ছিক, TxID আবশ্যক (case অপরিবর্তিত)
      snd = String(B.sender || '').trim().replace(/[<>"']/g, '').slice(0, 80);
      trx = String(B.trx || B.txid || B.txId || '').trim();
      if (!/^[A-Za-z0-9-]{6,80}$/.test(trx)) fail(422, 'Enter a valid TxID/TxHash (6-80 characters)', 'সঠিক TxID/TxHash দিন (৬-৮০ অক্ষর)');
    } else {
      snd = String(B.sender || '').replace(/\D/g, ''); trx = String(B.trx || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      const vmode = normVerifyMode(p.verifyMode, 'sender');
      if (vmode !== 'unique' && snd.length < 10) fail(422, 'Enter the number you sent the money from (required). Transaction ID is optional.', 'যে নম্বর থেকে টাকা পাঠিয়েছেন সেটি দিন (অবশ্যই দিতে হবে)। Transaction ID ঐচ্ছিক।');
      if (vmode === 'trx' && !trx) fail(422, 'Enter the Transaction ID (required for this merchant).', 'Transaction ID দিন (এই মার্চেন্টের জন্য অবশ্যই দিতে হবে)।');
      if (trx && !/^[A-Z0-9]{6,20}$/.test(trx)) fail(422, 'Transaction ID is not valid — fix it or leave it empty (it is optional)', 'Transaction ID সঠিক নয় — ঠিক করুন অথবা ফাঁকা রাখুন (এটি ঐচ্ছিক)');
    }
    { const fr2 = fraudRules(await getGlobal()); const blocked = fr2.blockedSenders.split(/[\n,;]/).map(x => x.replace(/\D/g, '')).filter(Boolean);
      if (snd && blocked.some(x => normSenderNumber(x) === normSenderNumber(snd) || x.slice(-10) === String(snd).slice(-10))) { await pushSuspicious('blocked-sender', 'Blocked sender ' + snd + ' tried to submit', p.ref, p.uid, p.amount); fail(403, 'This sender number is blocked. Contact the merchant.', 'এই প্রেরক নম্বরটি ব্লক করা হয়েছে। মার্চেন্টের সাথে যোগাযোগ করুন।'); } }
    if (V14 && trx) await V14.assertTrxFree(p.uid, trx, p.ref); // v14 TrxID shield
    await R.hset('payment:' + p.ref, { sender: snd, trx, status: 'verifying' }); await R.sadd('pending', p.ref); await checkDupTrx({ ...p, sender: snd, trx }); await checkSenderSuspicious({ ...p, sender: snd, trx }); await FX.fraudCheck({ ...p, sender: snd, trx }); let _riskHold=false; if (PM2 && PM2.assessRisk) { try { const _rk = await PM2.assessRisk({ ...p, sender: snd, trx }); _riskHold = !!(_rk && _rk.hold); } catch {} } if (!_riskHold) await autoMatch(); if((await R.hget('payment:'+p.ref,'status'))==='verifying'){ if(typeof V7!=='undefined'&&V7&&V7.onVerifying){ try{await V7.onVerifying(p);}catch{} } else await sendTelegram(p.uid,'Payment pending verification\nRef: '+p.ref+'\nAmount: ৳'+Number(p.payAmount||p.amount)+(p.method?'\nMethod: '+p.method:'')); }
    return { body: { status: (await R.hget('payment:' + p.ref, 'status')) } };
  }
  if (a0 === 'payment' && a1 === 'retry' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status !== 'failed') fail(409, 'Not failed', 'ব্যর্থ নয়');
    await R.hset('payment:' + p.ref, { status: 'created', method: '', sender: '', trx: '', via: '' }); return { body: { ok: true } };
  }
  if (a0 === 'media' && m === 'GET') {
    const md = await R.hgetall('media:' + a1.replace(/[^a-f0-9]/g, '')); if (!md) fail(404, 'Not found', 'পাওয়া যায়নি');
    return { raw: Buffer.from(md.data, 'base64'), type: md.type };
  }
  // --- রেজিস্টার/লগইন ---
  if (a0 === 'register' && m === 'POST') {
    await throttle(req, 'reg', 15);
    const g = await getGlobal();
    if (maintenanceLive(g)) fail(503, 'The site is under maintenance. Please try again later.', 'সাইটে রক্ষণাবেক্ষণ চলছে। একটু পরে আবার চেষ্টা করুন।');
    if (g.registrationOpen === '0') fail(403, 'Registration is currently closed. Contact support.', 'রেজিস্ট্রেশন এখন বন্ধ আছে। সাপোর্টে যোগাযোগ করুন।');
    const name = String(B.name || '').trim().slice(0, 100), email = String(B.email || '').trim().toLowerCase(), pass = String(B.pass || ''), phone = String(B.phone || '').replace(/[^0-9+]/g, '').slice(0, 15);
    if (!name) fail(422, 'Enter your name', 'আপনার নাম দিন');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(422, 'Enter a valid email', 'সঠিক ইমেইল দিন');
    if (phone.replace(/\D/g, '').length < 10) fail(422, 'Enter your mobile number (01XXXXXXXXX)', 'আপনার মোবাইল নম্বর দিন (01XXXXXXXXX)');
    if (pass.length < 8) fail(422, 'Password must be at least 8 characters', 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
    if (B.pass2 !== undefined && String(B.pass2) !== pass) fail(422, 'Passwords do not match', 'দুটি পাসওয়ার্ড মিলছে না');
    if (!(B.terms === true || B.terms === 'on' || B.terms === 'true' || B.terms === '1')) fail(422, 'Please accept the Terms and Privacy Policy', 'শর্তাবলি ও গোপনীয়তা নীতি মেনে নিন');
    const id = await R.incr('seq:user');
    if ((await R.set('email:' + email, id, 'NX')) === null) fail(409, 'This email already exists. Log in instead.', 'এই ইমেইল আগে থেকেই আছে। লগইন করুন।');
    const base = { id, name, email, phone, pass: hashPass(pass), created: Date.now(), trialEnds: Date.now() + (Number(g.trialDays) || 3) * 864e5, plan: '', planExpires: '', wallets: '{}', smsNumbers: '[]', smsSenders: '[]', businessName: String(B.businessName || name).trim().slice(0, 100), paymentLink: '', supportWhatsapp: String(B.supportWhatsapp||phone).replace(/[^0-9+]/g,'').slice(0,20), supportContact: String(B.supportContact||email).trim().slice(0,120), supportEmail: String(B.supportEmail||email).trim().toLowerCase().slice(0,120), fpHash: B.fp ? sha(String(B.fp).slice(0,200)) : '', tokenVersion: '1' };
    if (!emailVerificationOn()) {
      // SMTP/Resend সেট নেই: OTP ছাড়াই অ্যাকাউন্ট চালু, সরাসরি dashboard + API key
      await R.hset('user:' + id, { ...base, verified: '1', verifyHash: '', verifyExp: '' });
      await R.sadd('users:all', id);
      const refCode = await applyReferral(id, B.refCode || B.referral || B.ref, g, { fp: B.fp ? sha(String(B.fp).slice(0,200)) : '', ip: String(req.headers['x-forwarded-for']||'').split(',')[0].trim() });
      await pushActivity('register', email, id);
      const apiKey = await issueApiKey(id);
      return { body: { ok: true, needsVerification: false, emailVerification: false, email, refCode, token: await signUser(id), user: { name, email }, apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } };
    }
    const code = String(crypto.randomInt(100000, 1000000));
    await R.hset('user:' + id, { ...base, verified: '', verifyHash: sha(code), verifyExp: Date.now() + 10 * 60000 });
    await R.sadd('users:all', id);
    const refCode = await applyReferral(id, B.refCode || B.referral || B.ref, g, { fp: B.fp ? sha(String(B.fp).slice(0,200)) : '', ip: String(req.headers['x-forwarded-for']||'').split(',')[0].trim() });
    await pushActivity('register', email, id);
    const sent = await sendEmail(email, SITE() + ' verification code', 'Your ' + SITE() + ' verification code is ' + code + ' (valid 10 minutes).');
    if (!sent) { await R.set('admincode:' + email, code, 'EX', 600); }
    return { body: { ok: true, needsVerification: true, emailVerification: true, email, refCode, emailSent: sent, message: sent ? 'Verification code sent to your email' : 'The verification code could not be emailed. Ask the site admin for your code (the Admin panel shows it).', ...(ENV.LOCAL_TEST === '1' ? { devCode: code } : {}) } };
  }
  if (a0 === 'verify' && m === 'POST') {
    await throttle(req, 'verify', 20);
    const email = String(B.email || '').trim().toLowerCase(), code = String(B.code || '').replace(/\D/g, '');
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    if (!us) fail(404, 'Account not found. Register first.', 'অ্যাকাউন্ট পাওয়া যায়নি। আগে রেজিস্টার করুন।');
    if (isVerified(us)) fail(409, 'Email already verified. Log in with your password.', 'ইমেইল আগেই যাচাই হয়েছে। পাসওয়ার্ড দিয়ে লগইন করুন।');
    if (!us.verifyHash || Date.now() > Number(us.verifyExp || 0)) fail(410, 'Verification code expired. Request a new code.', 'যাচাই কোডের মেয়াদ শেষ। নতুন কোড নিন।');
    if (!same(sha(code), us.verifyHash)) fail(401, 'Wrong verification code', 'যাচাই কোড ভুল');
    await R.hset('user:' + id, { verified: '1', verifyHash: '', verifyExp: '' }); await R.del('admincode:' + email);
    const apiKey = await issueApiKey(id);
    return { body: { token: await signUser(id), user: { name: us.name, email: us.email }, apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } };
  }
  if (a0 === 'resend-code' && m === 'POST') {
    await throttle(req, 'resend', 6);
    const email = String(B.email || '').trim().toLowerCase();
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    if (!us) fail(404, 'Account not found', 'অ্যাকাউন্ট পাওয়া যায়নি');
    if (!emailVerificationOn()) return { body: { ok: true, needsVerification: false, emailVerification: false, message: 'Email verification is off. Log in directly.', message_bn: 'ইমেইল যাচাই বন্ধ আছে। সরাসরি লগইন করুন।' } };
    if (isVerified(us)) fail(409, 'Email already verified. Log in.', 'ইমেইল আগেই যাচাই হয়েছে। লগইন করুন।');
    const code = String(crypto.randomInt(100000, 1000000));
    await R.hset('user:' + id, { verifyHash: sha(code), verifyExp: Date.now() + 10 * 60000 });
    const sent = await sendEmail(email, SITE() + ' verification code', 'Your ' + SITE() + ' verification code is ' + code + ' (valid 10 minutes).');
    if (!sent) await R.set('admincode:' + email, code, 'EX', 600);
    return { body: { ok: true, emailSent: sent, ...(ENV.LOCAL_TEST === '1' ? { devCode: code } : {}) } };
  }
  if (a0 === 'forgot' && m === 'POST') {
    await throttle(req, 'forgot', 8);
    const email = String(B.email || '').trim().toLowerCase();
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    let devToken = '';
    if (us) {
      const tok = rand(24); devToken = tok;
      await R.hset('user:' + id, { resetHash: sha(tok), resetExp: Date.now() + 3600000 });
      const link = origin(req) + '/app.html#/reset/' + tok + '?email=' + encodeURIComponent(email);
      const sent = await sendEmail(email, SITE() + ' password reset', 'Reset your ' + SITE() + ' password (valid 1 hour): ' + link);
      if (!sent) await R.set('adminreset:' + email, tok, 'EX', 3600);
    }
    return { body: emailProviderSet()
      ? { ok: true, message: 'If this email has an account, a password reset link has been sent to it. Check your inbox and spam folder.', message_bn: 'এই ইমেইলে অ্যাকাউন্ট থাকলে পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে। ইনবক্স ও স্প্যাম ফোল্ডার দেখুন।', ...(ENV.LOCAL_TEST === '1' && devToken ? { devToken } : {}) }
      : { ok: true, message: 'Email sending is not set up on this site yet. If this email has an account, ask the site admin for your password reset link (the Admin panel shows it, valid for 1 hour).', message_bn: 'এই সাইটে এখনো ইমেইল পাঠানোর ব্যবস্থা নেই। এই ইমেইলে অ্যাকাউন্ট থাকলে সাইট অ্যাডমিনের কাছে পাসওয়ার্ড রিসেট লিংক চান (অ্যাডমিন প্যানেলে দেখা যাবে, মেয়াদ ১ ঘণ্টা)।', ...(ENV.LOCAL_TEST === '1' && devToken ? { devToken } : {}) } };
  }
  if (a0 === 'reset' && m === 'POST') {
    await throttle(req, 'reset', 10);
    const email = String(B.email || '').trim().toLowerCase(), tok = String(B.token || ''), pass = String(B.pass || '');
    if (pass.length < 8) fail(422, 'Password must be at least 8 characters', 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
    if (B.pass2 !== undefined && String(B.pass2) !== pass) fail(422, 'Passwords do not match', 'দুটি পাসওয়ার্ড মিলছে না');
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    if (!us || !us.resetHash || Date.now() > Number(us.resetExp || 0) || !same(sha(tok), us.resetHash)) fail(401, 'Reset link is invalid or expired. Request a new one.', 'রিসেট লিংক ভুল বা মেয়াদ শেষ। নতুন করে নিন।');
    await R.hset('user:' + id, { pass: hashPass(pass), resetHash: '', resetExp: '', tokenVersion: String(Number(us.tokenVersion||1)+1) }); await R.del('adminreset:' + email);
    return { body: { ok: true } };
  }
  if (a0 === 'login' && m === 'POST') {
    await throttle(req, 'login', 20);
    const email = String(B.email || '').trim().toLowerCase();
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    if (!us || !checkPass(String(B.pass || ''), us.pass)) fail(401, 'Incorrect email or password', 'ইমেইল বা পাসওয়ার্ড ভুল');
    if (us.suspended === '1') fail(403, 'Your account is suspended. Contact support.', 'আপনার অ্যাকাউন্ট স্থগিত করা হয়েছে। সাপোর্টে যোগাযোগ করুন।');
    if (us.totpSecret && !(PM && PM.verifyTotp && PM.verifyTotp(us.totpSecret, String(B.totp || B.code || '')))) { const e = new HttpError(401, 'Enter the 6-digit code from your authenticator app', 'Authenticator app-এর ৬ সংখ্যার কোড দিন'); e.code = 'TOTP_REQUIRED'; throw e; }
    if (!isVerified(us)) { const e = new HttpError(403, 'Verify your email first. Enter the 6-digit code sent to ' + email + '.', 'আগে ইমেইল যাচাই করুন। ' + email + '-এ পাঠানো ৬ সংখ্যার কোড দিন।'); e.code = 'EMAIL_NOT_VERIFIED'; throw e; }
    if (us.apiKey && !us.apiKeyHash) await apiKeyUid(us.apiKey); // legacy key hash migration
    let apiKey = '';
    if (!emailVerificationOn() && us.verified !== '1') await R.hset('user:' + id, { verified: '1', verifyHash: '', verifyExp: '' }); // আগে আটকে থাকা unverified ইউজার চালু হয়ে যাবে
    if (!us.apiKeyHash && !us.apiKey && us.apiKeyRevoked !== '1') apiKey = await issueApiKey(id);
    await pushActivity('login', us.email, id);
    return { body: { token: await signUser(id), user: { name: us.name, email: us.email }, ...(apiKey ? { apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } : {}) } };
  }
  // --- লগইন করা ইউজার ---
  if (a0 === 'me' && m === 'GET') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid); if (!us) fail(401, 'Please log in', 'লগইন করুন');
    if (us.apiKey && !us.apiKeyHash) { await apiKeyUid(us.apiKey); Object.assign(us, await R.hgetall('user:' + uid)); }
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, 49); const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    for (const p of pays) { const exp = Number(p.expiresAt || (Number(p.created) + 15 * 60000)); if (p.status === 'created' && Date.now() > exp) { p.status = 'expired'; await R.hset('payment:' + p.ref, { status: 'expired' }); } }
    const devIds = await R.smembers('user:' + uid + ':devices'); const devs = (await R.hgetallMany(devIds.map(i => 'device:' + i))).filter(Boolean).sort((a, b) => b.id - a.id);
    const st = { paid: 0, pending: 0, waiting: 0, total: Number(await R.cmd('ZCARD', 'user:' + uid + ':payments')) };
    pays.forEach(p => { if (p.status === 'paid') st.paid += Number(p.amount); if (p.status === 'verifying') st.pending++; if (p.status === 'created') st.waiting++; });
    const ms = await methodsAll(); await autoMatch();
    const g = await getGlobal(); const ps = planState(us, g); const prices = planPrices(g); const allLimits = planLimits(g);
    const allRefs = await R.zrevrange('user:' + uid + ':payments', 0, 499);
    const allPays = (await R.hgetallMany(allRefs.map(r => 'payment:' + r))).filter(Boolean);
    const days = []; for (let i = 29; i >= 0; i--) { const d0 = new Date(); d0.setHours(0,0,0,0); d0.setDate(d0.getDate() - i); days.push({ date: d0.toISOString().slice(0,10), ts: d0.getTime(), amount: 0, count: 0 }); }
    const byMethod = {};
    allPays.forEach(x => { if (x.status === 'paid') { const day = days.find(d => Number(x.paidAt || x.created) >= d.ts && Number(x.paidAt || x.created) < d.ts + 864e5); if (day) { day.amount += Number(x.amount); day.count++; } const k = x.method || 'unknown'; byMethod[k] = (byMethod[k] || 0) + Number(x.amount); } });
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0,0,0,0);
    const linksThisMonth = allPays.filter(x => Number(x.created) >= monthStart.getTime()).length;
    const notifs = (await R.lrange('notif:' + uid, 0, 29)).map(x => parseJ(x, null)).filter(Boolean);
    const whlog = (await R.lrange('whlog:' + uid, 0, 19)).map(x => parseJ(x, null)).filter(Boolean);
    const alerts = [];
    if (ps.active && ps.expires - Date.now() < 3 * 864e5) alerts.push({ type: 'plan', title: 'Plan/trial ending soon', titleBn: 'প্ল্যান/ট্রায়াল শেষ হতে চলেছে' });
    if (!ps.active) alerts.push({ type: 'plan', title: 'Trial/plan ended — choose a plan', titleBn: 'ট্রায়াল/প্ল্যান শেষ — প্ল্যান বাছুন' });
    devs.forEach(d => { if (d.smsPaused === '1') alerts.push({ type: 'device-paused', title: 'SMS forwarding paused on ' + d.name + ' — payments will NOT auto-confirm until you resume in the app', titleBn: d.name + ' ডিভাইসে SMS ফরওয়ার্ডিং বন্ধ (paused) — অ্যাপে আবার চালু না করলে পেমেন্ট অটো সফল হবে না' }); else if (!online(d)) alerts.push({ type: 'device', title: 'Device offline: ' + d.name, titleBn: 'ডিভাইস সংযুক্ত নয়: ' + d.name }); });
    const refCode = await ensureRefCode(uid, us);
    const _mm = await merchantMethods(uid, '', 0); const receiveUsage = _mm.filter(x => x.numbers && x.numbers.length).map(x => ({ key:x.key, name:x.name, mtype:x.mtype, limitDay:x.limitDay, limitMonth:x.limitMonth, limitLevel:x.limitLevel, limitPercent:x.limitPercent, numbers:x.numbers })); const limitAlerts = limitAlertsFrom(_mm); if (limitAlerts.length) notifyLimitAlerts(uid).catch(()=>{});
    const shopRaw = await R.hgetall('shop:' + uid);
    const shop = shopRaw && shopRaw.slug ? { slug: shopRaw.slug, name: shopRaw.name || '', desc: shopRaw.desc || '', enabled: shopRaw.enabled !== '0' } : null;
    const storeIds = await R.smembers('user:' + uid + ':stores');
    const stores = (await R.hgetallMany(storeIds.map(i => 'store:' + i))).filter(x => x && x.deleted !== '1').map(pubStore);
    const authInfo = auth(req) || {};
    return { body: { shop, refCode, referral: { code: refCode, referrals: Number(us.referralCount || 0), daysEarned: Number(us.referralDaysEarned || 0) }, stores, teamRole: authInfo.team ? (authInfo.role || 'view') : 'owner', teamEmail: authInfo.team || '', user: { name: us.name, email: us.email, phone: us.phone || '', businessName: us.businessName || us.name || '', verified: isVerified(us), apiKeyMasked: us.apiKeyLast4 ? ('ak_••••••••' + us.apiKeyLast4) : '', apiKeyLast4: us.apiKeyLast4 || '', hasApiKey: !!(us.apiKeyHash || us.apiKey), designs: userDesigns(us), design: userDesigns(us)[0], suspended: us.suspended === '1', apiCalls: Number(us.apiCalls || 0), apiLastUsed: Number(us.apiLastUsed || 0), logo: us.logo ? '/api/media/' + us.logo : '', brandColor: us.brandColor || '', webhookUrl: us.webhookUrl || '', nextDesign: userDesigns(us)[Number((await R.get('rot:' + uid)) || 0) % userDesigns(us).length], checkoutDesigns: userCheckoutDesigns(us), nextCheckoutDesign: userCheckoutDesigns(us)[Number((await R.get('ckrot:' + uid)) || 0) % userCheckoutDesigns(us).length], dashTheme: dashThemeOf(us), invoiceTemplates: userInvoiceTemplates(us,g), nextInvoiceTemplate: userInvoiceTemplates(us,g)[Number((await R.get('invrot:' + uid)) || 0) % userInvoiceTemplates(us,g).length], invoiceTplAllowance: invTplAllowance(us,g), invoiceTemplateCounts: invTplCounts(g) },
      balance: money(Number(us.balance||0)), balanceUsd: Math.round((Number(us.balance||0)/usdRateOf(g))*100)/100, usdRate: usdRateOf(g), onboarding: accountStrength(us), accountStrength: accountStrength(us).percent, tutorialVideos: tutorialList(g), addFundTutorialUrl: (await getGlobal()).addFundTutorialUrl || '', settings: { supportWhatsapp:us.supportWhatsapp||'', supportContact:us.supportContact||'', supportEmail:us.supportEmail||'', cryptoCoins:sanitizeCryptoCoins(parseJ(us.cryptoCoins,{})), webhookEncryption:us.webhookEncryption==='1', hasWebhookSecret:!!us.webhookSecret, webhookSecretMasked:us.webhookSecret?('••••'+String(us.webhookSecret).slice(-4)):'', verifyMode:normVerifyMode(us.verifyMode,'sender'), verifyWindowMin:verifyWindowOf(us), telegramChatId:us.telegramChatId||'', telegramNotify:us.telegramNotify!=='0', hasTelegramBot:!!us.telegramBotToken, telegramBotMasked:us.telegramBotToken?('••••'+String(us.telegramBotToken).slice(-4)):'', cryptoRate:Number(us.cryptoRate)||0, cryptoApi:Object.fromEntries(CRYPTO_KEYS.map(k=>{const x=(parseJ(us.cryptoApi,{})[k]||{});return [k,{hasApiKey:!!x.apiKeyHash,apiKeyMasked:x.apiKeyLast4?('••••'+x.apiKeyLast4):'',hasApiSecret:!!x.apiSecretHash}];})), cryptoQr:Object.fromEntries(Object.entries(parseJ(us.cryptoQr,{})).map(([k,v])=>[k,'/api/media/'+v])), businessName: us.businessName || us.name || '', bank: (parseJ(us.wallets, {}).bank || {}), bankName: (parseJ(us.wallets, {}).bank || {}).bankName || '', bankAccountNumber: (parseJ(us.wallets, {}).bank || {}).number || '', bankBranch: (parseJ(us.wallets, {}).bank || {}).branch || '', bankAccountName: (parseJ(us.wallets, {}).bank || {}).accountName || '', phone: us.phone || '', wallets: parseJ(us.wallets, {}), paymentLink: us.paymentLink || '', smsSenders: smsSendersOf(us), smsNumbers: smsSendersOf(us).map(x => x.number).filter(Boolean), banglaQr: us.banglaQr ? '/api/media/' + us.banglaQr : '', logo: us.logo ? '/api/media/' + us.logo : '', brandColor: us.brandColor || '', webhookUrl: us.webhookUrl || '' },
      plan: { ...ps, planRequest: us.planRequest || '', plans: { trial: { ...PLANS.trial, limits: allLimits.trial, stores: allLimits.trial.stores, devices: allLimits.trial.devices, tx: allLimits.trial.tx, links: allLimits.trial.tx }, starter: { ...PLANS.starter, price: prices.starter, limits: allLimits.starter, stores: allLimits.starter.stores, devices: allLimits.starter.devices, tx: allLimits.starter.tx, links: allLimits.starter.tx }, pro: { ...PLANS.pro, price: prices.pro, limits: allLimits.pro, stores: allLimits.pro.stores, devices: allLimits.pro.devices, tx: allLimits.pro.tx, links: allLimits.pro.tx }, business: { ...PLANS.business, price: prices.business, limits: allLimits.business, stores: allLimits.business.stores, devices: allLimits.business.devices, tx: allLimits.business.tx, links: allLimits.business.tx } }, usage: { linksThisMonth, linksLimit: ps.tx, txThisMonth: linksThisMonth, txLimit: ps.tx, stores: stores.length, storesLimit: ps.stores, devices: devs.length, devicesLimit: ps.devices } }, chart: { days, byMethod }, notifications: notifs, unread: notifs.filter(n => !n.read).length, alerts, webhookLog: whlog, announcement: announcementLive(g) ? g.announcement : '', announcementEn: announcementLive(g) ? g.announcementEn : '', featureFlags: featureFlags(g), notifPrefs: parseJ(us.notifPrefs, {}), savedThemes: parseJ(us.savedThemes, []), support: { whatsapp: g.supportWhatsapp, telegram: g.supportTelegram, email: g.supportEmail },
      receiveUsage, limitAlerts, recvLimits: recvLimitsAll(g), stats: st, payments: pays.map(p => ({ ...pubPay(p), checkoutUrl: origin(req) + '/p/' + p.ref })), methods: Object.fromEntries(ms.map(x => [x.key, x.name])),
      devices: devs.map(d => ({ id: d.id, name: d.name, apiKeyMasked: d.apiKeyLast4 ? ('dk_••••••••' + d.apiKeyLast4) : (d.apiKey ? ('dk_••••••••' + String(d.apiKey).slice(-4)) : ''), online: !!online(d), lastSeen: Number(d.lastSeen || 0) * 1000, created: Number(d.created || 0) })), site: siteName(g) } };
  }
  if (a0 === 'settings' && m === 'POST') {
    const uid = needUser(req); const upd = {};
    if (B.businessName !== undefined) upd.businessName = String(B.businessName).trim().slice(0, 100);
    if (B.name !== undefined && String(B.name).trim()) upd.name = String(B.name).trim().slice(0, 100);
    if (B.phone !== undefined) upd.phone = String(B.phone).replace(/[^0-9+]/g, '').slice(0, 15);
    if (B.paymentLink !== undefined) { const v = String(B.paymentLink).trim().slice(0, 300); if (v && !/^https?:\/\//i.test(v)) fail(422, 'Payment link must start with https://', 'পেমেন্ট লিংক https:// দিয়ে শুরু হতে হবে'); upd.paymentLink = v; }
    if (B.wallets !== undefined || B.bank !== undefined || B.bankName !== undefined) { const curW = parseJ((await R.hgetall('user:' + uid) || {}).wallets, {}); const merged = { ...curW, ...(B.wallets || {}) }; const bk = B.bank || B.bankWallet || {}; const acct = bk.accountNumber || bk.number || B.bankAccountNumber || ''; if (B.bank !== undefined || B.bankName !== undefined || acct) merged.bank = { ...(curW.bank || {}), number: acct, bankName: bk.bankName || B.bankName || '', branch: bk.branch || B.bankBranch || '', accountName: bk.accountName || B.bankAccountName || '', enabled: bk.enabled !== false }; upd.wallets = JSON.stringify(sanitizeWallets(merged)); }
    if (B.smsSenders !== undefined || B.smsNumbers !== undefined) {
      const list = normalizeSmsSenders(B.smsSenders !== undefined ? B.smsSenders : B.smsNumbers);
      upd.smsSenders = JSON.stringify(list);
      upd.smsNumbers = JSON.stringify(list.map(x => x.number).filter(Boolean)); // পুরনো ফরম্যাটের সাথে মিল রাখতে
    }
    if (B.brandColor !== undefined) { const v = String(B.brandColor).trim(); if (v && !/^#[0-9a-f]{6}$/i.test(v)) fail(422, 'Brand colour must be like #4f46e5', 'ব্র্যান্ড রঙ #4f46e5-এর মতো হতে হবে'); upd.brandColor = v; }
    if (B.webhookUrl !== undefined) { const v = String(B.webhookUrl).trim().slice(0, 300); if (v && !/^https?:\/\//i.test(v)) fail(422, 'Webhook URL must start with https://', 'Webhook URL https:// দিয়ে শুরু হতে হবে'); if (v && B7) { const chk=B7.assertPublicUrl(v); if(!chk.ok) fail(422, 'Webhook URL is not allowed: '+chk.reason, 'Webhook URL অনুমোদিত নয়: '+chk.reason); } upd.webhookUrl = v; }
    if (B.verifyMode !== undefined) upd.verifyMode = normVerifyMode(B.verifyMode,'trx');
    if (B.verifyWindowMin !== undefined) { const v=Math.floor(Number(B.verifyWindowMin)); if(!isFinite(v)||v<1||v>180) fail(422,'Verification window must be 1-180 minutes','যাচাইয়ের সময় ১-১৮০ মিনিট হতে হবে'); upd.verifyWindowMin=String(v); }
    if (B.telegramChatId !== undefined) upd.telegramChatId = String(B.telegramChatId).trim().slice(0,40);
    if (B.telegramNotify !== undefined) upd.telegramNotify = B.telegramNotify ? '1' : '0';
    if (B.telegramBotToken !== undefined && String(B.telegramBotToken).trim()) { const tk=String(B.telegramBotToken).trim(); if(!/^\d+:[A-Za-z0-9_-]{20,}$/.test(tk)) fail(422,'Telegram bot token looks invalid','Telegram bot token সঠিক মনে হচ্ছে না'); upd.telegramBotToken=tk.slice(0,120); }
    if (B.delTelegramBot) upd.telegramBotToken='';
    if (B.cryptoRate !== undefined) { const v=Number(B.cryptoRate); if(!isFinite(v)||v<1||v>1000) fail(422,'Dollar exchange rate must be 1-1000 BDT','ডলার রেট ১-১০০০ টাকা হতে হবে'); upd.cryptoRate=String(v); }
    if (B.cryptoQrImages && typeof B.cryptoQrImages==='object') { const cur0=await R.hgetall('user:'+uid)||{}; const cq=parseJ(cur0.cryptoQr,{});
      for(const k of Object.keys(B.cryptoQrImages)){ if(!/^(binance|bybit|payeer|nowpayments|oxapay|cryptomus|coinpayments)_(uid|trc20|bep20)$/.test(k)) continue;
        if(B.cryptoQrImages[k]){ const id=await saveImage(B.cryptoQrImages[k]); if(cq[k]) await R.del('media:'+cq[k]); cq[k]=id; } }
      upd.cryptoQr=JSON.stringify(cq); }
    if (B.cryptoApi && typeof B.cryptoApi==='object') { const cur0=await R.hgetall('user:'+uid)||{}; const ca=parseJ(cur0.cryptoApi,{});
      for(const k of CRYPTO_KEYS){ const x=B.cryptoApi[k]||{};
        if(x.apiKey) ca[k]={...(ca[k]||{}),apiKeyHash:sha(x.apiKey),apiKeyLast4:String(x.apiKey).slice(-4)};
        if(x.apiSecret) ca[k]={...(ca[k]||{}),apiSecretHash:sha(x.apiSecret),apiSecretLast4:String(x.apiSecret).slice(-4)};
        if(x.clear) delete ca[k]; }
      upd.cryptoApi=JSON.stringify(ca); }
    if (B.supportWhatsapp !== undefined) { const v=String(B.supportWhatsapp).replace(/[^0-9+]/g,'').slice(0,20); if(v.replace(/\D/g,'').length<10) fail(422,'Support WhatsApp number is required (at least 10 digits)','সাপোর্ট WhatsApp নম্বর বাধ্যতামূলক (কমপক্ষে ১০ সংখ্যা)'); upd.supportWhatsapp=v; }
    if (B.supportContact !== undefined) { const v=String(B.supportContact).trim().slice(0,120); if(v.length<3) fail(422,'Support contact is required','সাপোর্ট যোগাযোগ বাধ্যতামূলক'); upd.supportContact=v; }
    if (B.supportEmail !== undefined) { const v=String(B.supportEmail).trim().toLowerCase().slice(0,120); if(v&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) fail(422,'Support email is not valid','সাপোর্ট ইমেইল সঠিক নয়'); upd.supportEmail=v; if(v&&B.supportContact===undefined) upd.supportContact=v; }
    if (B.cryptoCoins !== undefined) upd.cryptoCoins=JSON.stringify(sanitizeCryptoCoins(B.cryptoCoins));
    if (B.webhookEncryption !== undefined) upd.webhookEncryption=B.webhookEncryption?'1':'';
    if (B.webhookSecret !== undefined && String(B.webhookSecret).trim()) { const v=String(B.webhookSecret).trim(); if(v.length<8) fail(422,'Webhook secret must be at least 8 characters','Webhook secret কমপক্ষে ৮ অক্ষরের হতে হবে'); upd.webhookSecret=v.slice(0,200); }
    if (B.delWebhookSecret) { upd.webhookSecret=''; upd.webhookEncryption=''; }
    const curUs = await R.hgetall('user:' + uid) || {};
    if (B.delBanglaQr && curUs.banglaQr) { await R.del('media:' + curUs.banglaQr); upd.banglaQr = ''; }
    if (B.banglaQr) { const id = await saveImage(B.banglaQr); if (curUs.banglaQr) await R.del('media:' + curUs.banglaQr); upd.banglaQr = id; }
    if (B.delLogo && curUs.logo) { await R.del('media:' + curUs.logo); upd.logo = ''; }
    if (B.logo) { const id = await saveImage(B.logo); if (curUs.logo) await R.del('media:' + curUs.logo); upd.logo = id; }
    await R.hset('user:' + uid, upd); return { body: { ok: true } };
  }

  // --- ইউজার: অ্যাক্টিভিটি ফিড / নোটিফিকেশন পছন্দ / এক্সপোর্ট সেন্টার / API প্লেগ্রাউন্ড / সেভ করা থিম ---
  if (a0 === 'realtime' && m === 'GET') { // v3 near-realtime: web 7s poll (Vercel-এ SSE টেকসই নয়), signature বদলালেই UI refresh
    const uid = needUser(req);
    try { await autoMatch(); } catch {}
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, 49);
    const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    const smsIds = await R.lrange('user:' + uid + ':received', 0, 29);
    const smsRecs = (await R.hgetallMany(smsIds.map(i => 'received:' + i))).filter(Boolean);
    const smsSt = await smsStates(uid, smsRecs);
    const devIds = await R.smembers('user:' + uid + ':devices');
    const devices = [];
    for (const id of devIds) { const d = await R.hgetall('device:' + id); if (d) devices.push({ id: d.id, online: !!online(d), smsPaused: d.smsPaused === '1' }); }
    const activity = await userActivity(uid, 30);
    const payments = pays.slice(0, 30).map(x => ({ ref: x.ref, status: x.status, amount: Number(x.amount) }));
    const sms = smsRecs.map((r, i) => ({ id: r.id, state: smsSt[i].state, matched: r.matched || '' }));
    const signature = sha(JSON.stringify([payments, sms, devices, activity[0] ? activity[0].id + activity[0].at : '']));
    return { body: { ok: true, version: VERSION, syncedAt: Date.now(), signature, payments, sms, devices, activity } };
  }
  if (a0 === 'activity' && m === 'GET') {
    const uid = needUser(req);
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, 49);
    const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    const notifs = (await R.lrange('notif:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(Boolean);
    const events = await userActivity(uid, 50);
    const feed = [
      ...events.map(e => ({ kind: 'event', type: e.type || '', detail: e.detail || '', at: Number(e.at || 0) })),
      ...notifs.map(n => ({ kind: 'notif', type: n.type || '', title: n.title || '', titleBn: n.titleBn || '', body: n.body || '', read: !!n.read, at: Number(n.at || 0) }))
    ].sort((a, b) => b.at - a.at).slice(0, 80);
    return { body: { activity: feed, syncedAt: Date.now() } };
  }
  if (a0 === 'notif-prefs' && m === 'GET') { const uid = needUser(req); const us = await R.hgetall('user:' + uid) || {}; return { body: { prefs: parseJ(us.notifPrefs, {}) } }; }
  if (a0 === 'notif-prefs' && m === 'POST') {
    const uid = needUser(req); const src = (B.prefs && typeof B.prefs === 'object') ? B.prefs : B;
    const out = {}; for (const k of ['payment','plan','referral','wallet','ticket','refund','system','topup','withdraw']) if (src[k] !== undefined) out[k] = !!src[k];
    await R.hset('user:' + uid, { notifPrefs: JSON.stringify(out) }); return { body: { ok: true, prefs: out } };
  }
  if (a0 === 'themes' && m === 'GET') { const uid = needUser(req); const us = await R.hgetall('user:' + uid) || {}; return { body: { themes: parseJ(us.savedThemes, []) } }; }
  if (a0 === 'themes' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid) || {}; let list = parseJ(us.savedThemes, []);
    if (B.deleteId) { list = list.filter(x => x.id !== String(B.deleteId)); }
    else {
      const design = /^d([1-9]|10)$/.test(B.design || '') ? B.design : 'd1';
      const color = /^#[0-9a-f]{6}$/i.test(B.color || '') ? B.color : '#4f46e5';
      list.unshift({ id: rand(4), name: String(B.name || 'Theme').trim().slice(0, 40) || 'Theme', design, color, dark: !!B.dark, created: Date.now() });
      list = list.slice(0, 12);
    }
    await R.hset('user:' + uid, { savedThemes: JSON.stringify(list) }); return { body: { ok: true, themes: list } };
  }
  if (a0 === 'export-center' && m === 'GET') {
    const uid = needUser(req); const type = String(q.type || 'payments');
    const refs = await R.zrange('user:' + uid + ':payments', 0, -1);
    const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean).sort((a, b) => b.created - a.created);
    if (type === 'invoices') {
      const irefs = await R.zrange('user:' + uid + ':invoices', 0, -1);
      const invs = (await R.hgetallMany(irefs.map(r => 'invoice:' + r))).filter(Boolean);
      const rows = [['Ref','Customer','Email','Phone','Amount','Status','Due','Created'], ...invs.map(v => [v.ref, v.customerName || '', v.customerEmail || '', v.customerPhone || '', v.amount || v.total || '', v.status || '', v.dueDate || '', v.created ? new Date(Number(v.created)).toISOString() : ''])];
      return { raw: Buffer.from(toCsv(rows)), type: 'text/csv; charset=utf-8', filename: 'invoices.csv' };
    }
    if (type === 'customers') {
      const byKey = {}; for (const x of pays) { const k = x.customerEmail || x.customerPhone || x.sender || ''; if (!k) continue; const c = byKey[k] = byKey[k] || { name: x.customerName || '', email: x.customerEmail || '', phone: x.customerPhone || x.sender || '', count: 0, total: 0 }; c.count++; if (x.status === 'paid') c.total += Number(x.amount || 0); }
      const rows = [['Name','Email','Phone','Payments','PaidTotal'], ...Object.values(byKey).map(c => [c.name, c.email, c.phone, c.count, c.total])];
      return { raw: Buffer.from(toCsv(rows)), type: 'text/csv; charset=utf-8', filename: 'customers.csv' };
    }
    if (type === 'wallet') {
      const ledger = (await R.lrange('walletledger:' + uid, 0, 499)).map(x => parseJ(x, null)).filter(Boolean);
      const rows = [['Type','Amount','BalanceAfter','Note','At'], ...ledger.map(e => [e.type || '', e.amount || '', e.balanceAfter ?? '', e.note || '', e.at ? new Date(Number(e.at)).toISOString() : ''])];
      return { raw: Buffer.from(toCsv(rows)), type: 'text/csv; charset=utf-8', filename: 'wallet-ledger.csv' };
    }
    const rows = [['Ref','Amount','Status','Method','Sender','TrxID','Note','Customer','Created','PaidAt'], ...pays.map(x => [x.ref, x.amount, x.status, x.method, x.sender, x.trx, x.note, x.customerName || '', new Date(Number(x.created)).toISOString(), x.paidAt ? new Date(Number(x.paidAt)).toISOString() : ''])];
    return { raw: Buffer.from(toCsv(rows)), type: 'text/csv; charset=utf-8', filename: 'payments.csv' };
  }
  if (a0 === 'playground' && m === 'POST') {
    const uid = needUser(req); const action = String(B.action || 'create');
    if (action === 'create') {
      const amount = Number(B.amount || 100);
      const ref = await createPayment(uid, amount, String(B.note || 'API playground test').slice(0, 200), '', '', { source: 'playground' });
      return { body: { ok: true, action, ref, status: 'created', amount, checkout_url: origin(req) + '/p/' + ref, checkoutUrl: origin(req) + '/p/' + ref } };
    }
    if (action === 'verify' || action === 'status') {
      const p = await loadPay(B.ref); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
      return { body: { ok: true, action, ...pubPay(p), verified: p.status === 'paid', paid: p.status === 'paid' } };
    }
    fail(422, 'Choose create, verify or status', 'create, verify বা status বাছুন');
  }
  if (a0 === 'notifications' && m === 'GET') { const uid = needUser(req); const list = (await R.lrange('notif:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(Boolean); return { body: { notifications: list, unread: list.filter(n => !n.read).length } }; }
  if (a0 === 'notifications' && a1 === 'read' && m === 'POST') { const uid = needUser(req); const list = (await R.lrange('notif:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(Boolean); await R.del('notif:' + uid); for (const n of list.reverse()) { n.read = '1'; await R.lpush('notif:' + uid, JSON.stringify(n)); } return { body: { ok: true } }; }
  if (a0 === 'webhook' && a1 === 'test' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid) || {};
    const url = String(B.url || us.webhookUrl || '').trim(); if (!/^https?:\/\//i.test(url)) fail(422, 'Set a webhook URL first (Settings / API section)', 'আগে webhook URL বসান (সেটিংস / API অংশে)');
    const log = await sendWebhook(uid, url, { event: 'webhook.test', ref: 'TEST', amount: 0, method: '', status: 'test' });
    return { body: { ok: log.ok, status: log.status, log } };
  }
  if (a0 === 'webhook' && a1 === 'log' && m === 'GET') { const uid = needUser(req); return { body: { log: (await R.lrange('whlog:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(Boolean) } }; }
  if (a0 === 'apikey' && a1 === 'regenerate' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid);
    if (!us || !checkPass(String(B.pass || ''), us.pass)) fail(401, 'Enter your password to regenerate the API key', 'API key নতুন করতে পাসওয়ার্ড দিন');
    if (!isVerified(us)) fail(403, 'Verify your email first', 'আগে ইমেইল যাচাই করুন');
    const key = await issueApiKey(uid); return { body: { ok: true, apiKey: key, note: 'Save this API key now. It is shown only once. The old key no longer works.' } };
  }
  if (a0 === 'apikey' && a1 === 'revoke' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid);
    if (!us || !checkPass(String(B.pass || ''), us.pass)) fail(401, 'Enter your password to revoke the API key', 'API key বাতিল করতে পাসওয়ার্ড দিন');
    if (us.apiKeyHash) await R.del('apikeyhash:' + us.apiKeyHash);
    if (us.apiKey) await R.del('apikey:' + us.apiKey);
    await R.hset('user:' + uid, { apiKeyHash: '', apiKeyLast4: '', apiKey: '', apiKeyRevoked: '1' });
    return { body: { ok: true } };
  }
  if (a0 === 'password' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid);
    if (!us || !checkPass(String(B.current || ''), us.pass)) fail(401, 'Current password is wrong', 'বর্তমান পাসওয়ার্ড ভুল');
    const pass = String(B.pass || ''); if (pass.length < 8) fail(422, 'New password must be at least 8 characters', 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
    if (B.pass2 !== undefined && String(B.pass2) !== pass) fail(422, 'Passwords do not match', 'দুটি পাসওয়ার্ড মিলছে না');
    await R.hset('user:' + uid, { pass: hashPass(pass) }); return { body: { ok: true } };
  }
  if (a0 === 'plan' && a1 === 'request' && m === 'POST') {
    const uid = needUser(req); const plan = String(B.plan || '');
    if (!['starter', 'pro', 'business'].includes(plan)) fail(422, 'Choose Starter, Pro or Business', 'Starter, Pro বা Business বাছুন');
    await R.hset('user:' + uid, { planRequest: plan + '|' + Date.now() });
    const price = planPrices(await getGlobal())[plan]; await pushNotif(uid, 'plan', 'Plan requested: ' + plan, 'প্ল্যানের অনুরোধ: ' + plan, '৳' + price); return { body: { ok: true, plan, price, message: 'Pay ৳' + price + ' by bKash to the site admin and share your account email. Admin will activate your plan.' } };
  }
  if (a0 === 'account' && a1 === 'delete' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid);
    if (!us || !checkPass(String(B.pass || ''), us.pass)) fail(401, 'Enter your password to delete the account', 'অ্যাকাউন্ট মুছতে পাসওয়ার্ড দিন');
    if (us.apiKeyHash) await R.del('apikeyhash:' + us.apiKeyHash);
    if (us.apiKey) await R.del('apikey:' + us.apiKey);
    const devIds = await R.smembers('user:' + uid + ':devices');
    for (const did of devIds) { const d = await R.hgetall('device:' + did); if (d) { if (d.apiKeyHash) await R.del('devkeyhash:' + d.apiKeyHash); if (d.apiKey) await R.del('devkey:' + d.apiKey); await R.del('device:' + did); await R.srem('devices:all', did); } }
    await R.del('email:' + us.email, 'user:' + uid, 'user:' + uid + ':devices', 'user:' + uid + ':payments', 'unmatched:' + uid, 'rot:' + uid);
    await R.srem('users:all', uid);
    return { body: { ok: true } };
  }
  if (a0 === 'payments' && (a1 === 'list' || a1 === 'export') && m === 'GET') {
    const uid = needUser(req); const refs = await R.zrevrange('user:' + uid + ':payments', 0, 999);
    let pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    if (q.status) pays = pays.filter(p => p.status === q.status);
    if (q.method) pays = pays.filter(p => p.method === q.method);
    if (q.from) pays = pays.filter(p => Number(p.created) >= Number(q.from));
    if (q.to) pays = pays.filter(p => Number(p.created) <= Number(q.to));
    if (q.q) { const needle = String(q.q).toLowerCase(); pays = pays.filter(p => [p.ref, p.note, p.sender, p.trx].join(' ').toLowerCase().includes(needle)); }
    if (a1 === 'export') return { raw: Buffer.from(toCsv([['Ref','Amount','Status','Method','Sender','TrxID','Note','Created','PaidAt'], ...pays.map(p => [p.ref, p.amount, p.status, p.method, p.sender, p.trx, p.note, new Date(Number(p.created)).toISOString(), p.paidAt ? new Date(Number(p.paidAt)).toISOString() : ''])])), type: 'text/csv; charset=utf-8', filename: 'payments.csv' };
    return { body: { payments: pays.slice(0, 200).map(p => ({ ...pubPay(p), checkoutUrl: origin(req) + '/p/' + p.ref })) } };
  }
  if (a0 === 'payments' && a1 === 'detail' && m === 'GET') {
    const uid = needUser(req); const p = await loadPay(q.ref); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    const wh = (await R.lrange('whlog:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(x => x && x.ref === p.ref);
    return { body: { payment: { ...pubPay(p), checkoutUrl: origin(req) + '/p/' + p.ref }, webhookLog: wh } };
  }
  if (a0 === 'payments' && a1 === 'webhook-retry' && m === 'POST') {
    const uid = needUser(req); const p = await loadPay(B.ref); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    const log = await webhook(p); if (!log) fail(422, 'No webhook URL set for this payment/account', 'এই পেমেন্ট/অ্যাকাউন্টে webhook URL সেট নেই');
    return { body: { ok: log.ok, status: log.status, log } };
  }
  if (a0 === 'design' && m === 'POST') {
    const uid = needUser(req); const upd = {}; const out = { ok: true };
    if (B.designs !== undefined || B.design !== undefined) {
      const want = Array.isArray(B.designs) ? B.designs : (B.design ? [B.design] : []);
      const list = DESIGN_ORDER.filter(d => want.includes(d));
      if (!list.length || want.some(d => !DESIGN_RE.test(String(d)))) fail(422, 'Choose at least one valid design', 'কমপক্ষে একটি সঠিক ডিজাইন বাছুন');
      upd.designs = list.join(','); upd.design = list[0]; out.designs = list;
    }
    if (B.checkoutDesigns !== undefined || B.checkoutDesign !== undefined) {
      const want = Array.isArray(B.checkoutDesigns) ? B.checkoutDesigns : [B.checkoutDesign];
      const list = CK_ORDER.filter(d => want.includes(d));
      if (!list.length || want.some(d => !CK_RE.test(String(d)))) fail(422, 'Choose at least one valid checkout design', 'কমপক্ষে একটি সঠিক চেকআউট ডিজাইন বাছুন');
      upd.checkoutDesigns = list.join(','); out.checkoutDesigns = list;
    }
    if (B.invoiceTemplates !== undefined || B.invoiceTemplate !== undefined) {
      const want = Array.isArray(B.invoiceTemplates) ? B.invoiceTemplates : [B.invoiceTemplate];
      const list = INV_ORDER.filter(d => want.includes(d));
      if (!list.length || want.some(d => !INV_RE.test(String(d)))) fail(422, 'Choose at least one valid invoice template', 'কমপক্ষে একটি সঠিক ইনভয়েস টেমপ্লেট বাছুন');
      const owner = await R.hgetall('user:' + uid) || {}; const g = await getGlobal(); const allow = invTplAllowance(owner, g);
      const locked = list.filter(d => INV_ORDER.indexOf(d) >= allow);
      if (locked.length) fail(402, 'Invoice template ' + locked.join(', ') + ' is locked on your plan (first ' + allow + ' unlocked). Upgrade your plan to use more templates.', 'ইনভয়েস টেমপ্লেট ' + locked.join(', ') + ' আপনার প্ল্যানে লক করা (প্রথম ' + allow + 'টি খোলা)। আরও টেমপ্লেটের জন্য প্ল্যান আপগ্রেড করুন।');
      upd.invoiceTemplates = list.join(','); out.invoiceTemplates = list; out.invoiceTplAllowance = allow;
    }
    if (B.dashTheme !== undefined) {
      if (!DASH_RE.test(String(B.dashTheme))) fail(422, 'Choose a valid dashboard theme', 'সঠিক ড্যাশবোর্ড থিম বাছুন');
      upd.dashTheme = String(B.dashTheme); out.dashTheme = upd.dashTheme;
    }
    if (!Object.keys(upd).length) fail(422, 'Nothing to save', 'সেভ করার মতো কিছু নেই');
    await R.hset('user:' + uid, upd); return { body: out };
  }
  if (a0 === 'payments' && m === 'POST' && !a1) {
    const uid = needUser(req);
    const idemKey = idemKeyOf(req, B);
    const prev = await idemLookup(uid, idemKey);
    if (prev) return { body: { ref: prev.ref, amount: Number(prev.amount), discount: Number(prev.discount || 0), checkoutUrl: origin(req) + '/p/' + prev.ref, checkout_url: origin(req) + '/p/' + prev.ref, idempotent: true, successUrl: prev.successUrl || prev.returnUrl || '', cancelUrl: prev.cancelUrl || '', customerEmail: prev.customerEmail || '', metadata: parseMetadata(prev.metadata) } };
    if (B.storeId || B.store_id) await loadStore(uid, B.storeId || B.store_id);
    let amount = B.amount, invoiceRef = B.invoiceRef || '';
    if (invoiceRef) { const inv = await R.hgetall('invoice:' + String(invoiceRef).replace(/[^A-Z0-9]/gi, '')); if (!inv || inv.deleted === '1' || String(inv.uid) !== String(uid)) fail(404, 'Invoice not found', 'ইনভয়েস পাওয়া যায়নি'); if (amount === undefined || amount === '') amount = Math.max(0, Number(inv.total || 0) - Number(inv.paidAmount || 0)); }
    const cp = await resolveUserCoupon(uid, B.coupon, amount);
    const po = payOptsFromBody(B);
    const ref = await createPayment(uid, cp.total, B.note, B.callback_url || B.callbackUrl || B.callback || '', po.returnUrl, { storeId: B.storeId || B.store_id || '', invoiceRef, coupon: cp.code, discount: cp.discount, ...po });
    await idemStore(uid, idemKey, ref);
    const created = await R.hgetall('payment:' + ref) || {};
    return { body: { ref, amount: cp.total, discount: cp.discount, checkoutUrl: origin(req) + '/p/' + ref, checkout_url: origin(req) + '/p/' + ref, linkQrSvg: qrSvg(origin(req) + '/p/' + ref), successUrl: created.successUrl || '', cancelUrl: created.cancelUrl || '', customerEmail: created.customerEmail || '', metadata: parseMetadata(created.metadata) } };
  }
  if (a0 === 'payments' && a1 === 'act' && m === 'POST') {
    const uid = needUser(req); const p = await loadPay(B.ref); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    if (p.purpose === 'wallet_topup' && B.act === 'paid') fail(403, 'Wallet top-up is approved by the admin after checking the platform wallet. You cannot approve your own top-up.', 'ওয়ালেট টপ-আপ প্ল্যাটফর্ম ওয়ালেট যাচাই করে অ্যাডমিন অনুমোদন করেন। নিজের টপ-আপ নিজে অনুমোদন করা যাবে না।');
    await finalize(p.ref, B.act === 'paid' ? 'paid' : 'failed', 'manual', '', B.note); return { body: { ok: true } };
  }
  if (a0 === 'devices' && m === 'POST' && !a1) {
    const uid = needUser(req); const name = String(B.name || '').trim().slice(0, 60); if (!name) fail(422, 'Enter a device name', 'ডিভাইসের নাম দিন');
    const owner = await R.hgetall('user:' + uid) || {}; const ps = planState(owner, await getGlobal());
    const existing = await R.smembers('user:' + uid + ':devices');
    if (ps.active && ps.devices > 0 && existing.length >= ps.devices) fail(402, 'Your ' + ps.label + ' plan allows ' + ps.devices + ' SMS device(s). Upgrade your plan for more devices.', 'আপনার ' + ps.label + ' প্ল্যানে ' + ps.devices + 'টি SMS ডিভাইস চলবে। আরও ডিভাইসের জন্য প্ল্যান আপগ্রেড করুন।');
    const id = await R.incr('seq:device'); const key = 'dk_' + rand(20);
    await R.hset('device:' + id, { id, uid, name, apiKeyHash: sha(key), apiKeyLast4: key.slice(-4), apiKey: '', lastSeen: '', created: Date.now() }); await R.set('devkeyhash:' + sha(key), id); await R.sadd('user:' + uid + ':devices', id); await R.sadd('devices:all', id);
    return { body: { id, apiKey: key, note: 'Save this device key now. It is shown only once.' } };
  }
  if (a0 === 'devices' && a1 === 'delete' && m === 'POST') {
    const uid = needUser(req); const d = await R.hgetall('device:' + B.id); if (!d || String(d.uid) !== String(uid)) fail(404, 'Not found', 'পাওয়া যায়নি');
    if (d.apiKeyHash) await R.del('devkeyhash:' + d.apiKeyHash); if (d.apiKey) await R.del('devkey:' + d.apiKey); await R.del('device:' + d.id); await R.srem('user:' + uid + ':devices', d.id); await R.srem('devices:all', d.id); return { body: { ok: true } };
  }
  if (a0 === 'devices' && a1 === 'pair-code' && m === 'POST') {
    const uid = needUser(req); const d = await R.hgetall('device:' + B.id);
    if (!d || String(d.uid) !== String(uid)) fail(404, 'Device not found', 'ডিভাইস পাওয়া যায়নি');
    const code = String(crypto.randomInt(100000, 1000000));
    await R.set('pair:' + code, d.id, 'EX', 600);
    return { body: { ok: true, pairingCode: code, expiresInMinutes: 10, webhook: apiOrigin(req) + '/api/sms/webhook' } };
  }
  if (a0 === 'devices' && a1 === 'pair' && m === 'POST') {
    // SMS app: one-time pairing code -> fresh device key (old key rotated out)
    const code = String(B.pairingCode || B.code || '').replace(/\D/g, '');
    const did = code ? await R.get('pair:' + code) : null;
    if (!did) fail(401, 'Invalid or expired pairing code', 'Pairing code সঠিক নয় বা মেয়াদ শেষ');
    const d = await R.hgetall('device:' + did); if (!d) fail(404, 'Device not found', 'ডিভাইস পাওয়া যায়নি');
    await R.del('pair:' + code);
    if (d.apiKeyHash) await R.del('devkeyhash:' + d.apiKeyHash); if (d.apiKey) await R.del('devkey:' + d.apiKey);
    const key = 'dk_' + rand(20);
    await R.hset('device:' + did, { apiKeyHash: sha(key), apiKeyLast4: key.slice(-4), apiKey: '', lastSeen: Math.floor(Date.now() / 1000) });
    await R.set('devkeyhash:' + sha(key), did);
    const owner = await R.hgetall('user:' + d.uid) || {};
    return { body: { ok: true, connected: true, device: d.name, account: owner.name || '', site: SITE(), apiKey: key, webhook: apiOrigin(req) + '/api/sms/webhook' } };
  }
  // --- ইনভয়েস ---
  if (a0 === 'invoices' && m === 'POST' && !a1) {
    const uid = needUser(req);
    const items = Array.isArray(B.items) ? B.items.slice(0, 50).map(x => ({ name: String((x && x.name) || '').trim().slice(0, 120), qty: Math.max(0, Number(x && x.qty) || 0), price: Math.max(0, Number(x && x.price) || 0) })).filter(x => x.name && x.qty > 0) : [];
    let total = items.length ? money(items.reduce((a, x) => a + x.qty * x.price, 0)) : money(Number(B.amount) || 0);
    if (!total || total < 1) fail(422, 'Add items or an amount of at least ৳1', 'আইটেম অথবা কমপক্ষে ৳১ পরিমাণ দিন');
    const customer = String(B.customer || '').trim().slice(0, 100);
    if (!customer) fail(422, 'Enter the customer name', 'গ্রাহকের নাম দিন');
    if (B.storeId) await loadStore(uid, B.storeId);
    let ref = (F3 && await F3.nextInvoiceRef(uid)) || ('INV' + rand(5).toUpperCase());
    while (await R.hgetall('invoice:' + ref)) ref = (F3 && await F3.nextInvoiceRef(uid)) || ('INV' + rand(5).toUpperCase());
    const dueDate=String(B.dueDate||B.due_date||'').trim().slice(0,30); if(dueDate&&!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) fail(422,'Due date must be YYYY-MM-DD','শেষ তারিখ YYYY-MM-DD হতে হবে');
    const _invOwner = await R.hgetall('user:' + uid) || {}; const _invG = await getGlobal(); const _invAllow = invTplAllowance(_invOwner, _invG);
    let _invTpl;
    if (B.template !== undefined || B.invoiceTemplate !== undefined) { _invTpl = String(B.template || B.invoiceTemplate); if (!INV_RE.test(_invTpl)) fail(422, 'Choose a valid invoice template', 'সঠিক ইনভয়েস টেমপ্লেট বাছুন'); if (INV_ORDER.indexOf(_invTpl) >= _invAllow) fail(402, 'This invoice template is locked on your plan (first ' + _invAllow + ' unlocked). Upgrade your plan.', 'এই ইনভয়েস টেমপ্লেট আপনার প্ল্যানে লক করা (প্রথম ' + _invAllow + 'টি খোলা)। প্ল্যান আপগ্রেড করুন।'); }
    else { const _list = userInvoiceTemplates(_invOwner, _invG); const _n = await R.incr('invrot:' + uid); _invTpl = _list[(_n - 1) % _list.length]; }
    const inv = { ref, uid: String(uid), template: _invTpl, customer, address:String(B.address||B.customerAddress||B.customer_address||'').trim().slice(0,300), phone: String(B.phone || '').replace(/[^0-9+]/g, '').slice(0, 15), email: String(B.email || '').trim().toLowerCase().slice(0, 100), items: JSON.stringify(items), total, paidAmount: 0, status: 'unpaid', note: String(B.note || '').slice(0, 300), dueDate, created: Date.now(), storeId: String(B.storeId || ''), deleted: '' };
    await R.hset('invoice:' + ref, inv); await R.zadd('user:' + uid + ':invoices', Date.now(), ref);
    return { body: { invoice: { ...pubInvoice(inv), link: origin(req) + '/i/' + ref } } };
  }
  if (a0 === 'invoices' && m === 'GET' && !a1) {
    const uid = needUser(req);
    const refs = await R.zrevrange('user:' + uid + ':invoices', 0, 499);
    const list = (await R.hgetallMany(refs.map(r => 'invoice:' + r))).filter(x => x && x.deleted !== '1').map(x => ({ ...pubInvoice(x), link: origin(req) + '/i/' + x.ref }));
    return { body: { invoices: list } };
  }
  if (a0 === 'invoice' && m === 'GET') {
    const inv = await R.hgetall('invoice:' + String(q.ref || '').replace(/[^A-Z0-9]/gi, ''));
    if (!inv || inv.deleted === '1') fail(404, 'Invoice not found', 'ইনভয়েস পাওয়া যায়নি');
    const us = await R.hgetall('user:' + inv.uid) || {};
    return { body: { invoice: pubInvoice(inv), merchant: { name: us.businessName || us.name || '', businessName: us.businessName || '', logo: us.logo ? '/api/media/' + us.logo : '', brandColor: us.brandColor || '', supportWhatsapp: us.supportWhatsapp || '', supportEmail: us.supportEmail || us.supportContact || '', phone: us.phone || '' } } };
  }
  if (a0 === 'invoices' && a1 === 'pay' && m === 'POST') {
    await throttle(req, 'invpay', 30);
    const inv = await R.hgetall('invoice:' + String(B.ref || '').replace(/[^A-Z0-9]/gi, ''));
    if (!inv || inv.deleted === '1') fail(404, 'Invoice not found', 'ইনভয়েস পাওয়া যায়নি');
    const due = money(Number(inv.total || 0) - Number(inv.paidAmount || 0));
    if (due <= 0) fail(409, 'This invoice is already fully paid', 'এই ইনভয়েসের পুরো টাকা পরিশোধ হয়েছে');
    const amount = (B.amount === undefined || B.amount === '') ? due : money(Number(B.amount));
    if (!isFinite(amount) || amount < 1) fail(422, 'Amount must be at least ৳1', 'পরিমাণ কমপক্ষে ৳১ হতে হবে');
    if (amount > due + 0.01) fail(422, 'Amount cannot be more than the due amount ৳' + due, 'পরিমাণ বকেয়া ৳' + due + '-এর বেশি হতে পারবে না');
    const cp = await resolveUserCoupon(inv.uid, B.coupon, amount);
    const ref = await createPayment(inv.uid, cp.total, 'Invoice ' + inv.ref + (inv.note ? ' · ' + inv.note : ''), '', '', { invoiceRef: inv.ref, storeId: inv.storeId || '', coupon: cp.code, discount: cp.discount, customerName: B.customerName || inv.customer || '', customerPhone: B.customerPhone || inv.phone || '', source: 'invoice-pay' });
    return { body: { ref, amount: cp.total, discount: cp.discount, checkoutUrl: origin(req) + '/p/' + ref } };
  }
  if (a0 === 'invoices' && a1 === 'delete' && m === 'POST') {
    const uid = needUser(req);
    const inv = await R.hgetall('invoice:' + String(B.ref || '').replace(/[^A-Z0-9]/gi, ''));
    if (!inv || String(inv.uid) !== String(uid)) fail(404, 'Invoice not found', 'ইনভয়েস পাওয়া যায়নি');
    await R.hset('invoice:' + inv.ref, { deleted: '1' }); return { body: { ok: true } };
  }
  if (a0 === 'payments' && a1 === 'partial' && m === 'POST') {
    const uid = needUser(req);
    const rawRef = String(B.ref || '').replace(/[^A-Z0-9]/gi, '');
    const inv = await R.hgetall('invoice:' + rawRef);
    if (inv && inv.deleted !== '1' && String(inv.uid) === String(uid)) {
      const due = money(Number(inv.total || 0) - Number(inv.paidAmount || 0));
      const amount = (B.amount === undefined || B.amount === '') ? due : money(Number(B.amount));
      if (due <= 0) fail(409, 'This invoice is already fully paid', 'এই ইনভয়েসের পুরো টাকা পরিশোধ হয়েছে');
      if (!isFinite(amount) || amount < 1 || amount > due + 0.01) fail(422, 'Amount must be between ৳1 and the due amount ৳' + due, 'পরিমাণ ৳১ থেকে বকেয়া ৳' + due + '-এর মধ্যে হতে হবে');
      const ref = await createPayment(uid, amount, 'Invoice ' + inv.ref + ' (partial)', '', '', { invoiceRef: inv.ref, storeId: inv.storeId || '', customerName: inv.customer || '', customerPhone: inv.phone || '', source: 'invoice-pay' });
      return { body: { ref, amount, due, checkoutUrl: origin(req) + '/p/' + ref } };
    }
    const p = await loadPay(rawRef); if (String(p.uid) !== String(uid)) fail(404, 'Payment or invoice not found', 'পেমেন্ট বা ইনভয়েস পাওয়া যায়নি');
    const amount = money(Number(B.amount));
    if (!isFinite(amount) || amount < 1) fail(422, 'Amount must be at least ৳1', 'পরিমাণ কমপক্ষে ৳১ হতে হবে');
    const ref = await createPayment(uid, amount, (p.note || '') + ' (partial)', '', '', { invoiceRef: p.invoiceRef || '', storeId: p.storeId || '', customerName: p.customerName || '', customerPhone: p.customerPhone || p.sender || '' });
    return { body: { ref, amount, checkoutUrl: origin(req) + '/p/' + ref } };
  }
  // --- দোকান (shop page) ---
  if (a0 === 'shop' && m === 'POST' && !a1) {
    const uid = needUser(req);
    const slug = String(B.slug || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug) && !/^[a-z0-9]{3,40}$/.test(slug)) fail(422, 'Shop slug must be 3-40 characters: small letters, numbers and hyphens', 'দোকানের slug ৩-৪০ অক্ষরের হতে হবে: ছোট হাতের অক্ষর, সংখ্যা ও হাইফেন');
    const owner = await R.get('shopslug:' + slug);
    if (owner && String(owner) !== String(uid)) fail(409, 'This shop slug is already taken. Choose another.', 'এই slug আগে থেকেই নেওয়া আছে। অন্য একটি বাছুন।');
    const cur = await R.hgetall('shop:' + uid);
    if (cur && cur.slug && cur.slug !== slug) await R.del('shopslug:' + cur.slug);
    const shop = { uid: String(uid), slug, name: String(B.name || '').trim().slice(0, 100), desc: String(B.desc || '').trim().slice(0, 500), enabled: B.enabled === false || B.enabled === '0' ? '0' : '1', created: (cur && cur.created) || Date.now() };
    if (!shop.name) fail(422, 'Enter your shop name', 'দোকানের নাম দিন');
    await R.hset('shop:' + uid, shop); await R.set('shopslug:' + slug, String(uid));
    return { body: { shop: { slug: shop.slug, name: shop.name, desc: shop.desc, enabled: shop.enabled === '1', link: origin(req) + '/s/' + slug } } };
  }
  if (a0 === 'shop' && m === 'GET' && !a1) {
    const uid = needUser(req); const cur = await R.hgetall('shop:' + uid);
    return { body: { shop: cur && cur.slug ? { slug: cur.slug, name: cur.name || '', desc: cur.desc || '', enabled: cur.enabled !== '0', link: origin(req) + '/s/' + cur.slug } : null } };
  }
  if (a0 === 'shop' && a1 === 'page' && m === 'GET') {
    const slug = String(q.slug || '').trim().toLowerCase();
    const uid = await R.get('shopslug:' + slug);
    const shop = uid ? await R.hgetall('shop:' + uid) : null;
    if (!shop || shop.enabled === '0') fail(404, 'Shop not found', 'দোকান পাওয়া যায়নি');
    const us = await R.hgetall('user:' + uid) || {};
    const prodIds=await R.smembers('user:'+uid+':products'); const products=(await R.hgetallMany(prodIds.map(i=>'product:'+i))).filter(x=>x&&x.deleted!=='1'&&x.enabled!=='0').map(pubProduct);
    return { body: { shop: { slug: shop.slug, name: shop.name || '', desc: shop.desc || '', merchant: us.businessName || us.name || '', logo: us.logo ? '/api/media/' + us.logo : '', brandColor: us.brandColor || '', supportWhatsapp:us.supportWhatsapp||'', supportContact:us.supportContact||us.supportEmail||'' }, products, retentionNote:'Product/order data is kept for 30 days.', retentionNoteBn:'পণ্য/অর্ডারের তথ্য ৩০ দিন রাখা হয়।' } };
  }
  if (a0 === 'shop' && a1 === 'pay' && m === 'POST') {
    await throttle(req, 'shoppay', 30);
    const slug = String(B.slug || '').trim().toLowerCase();
    const uid = await R.get('shopslug:' + slug);
    const shop = uid ? await R.hgetall('shop:' + uid) : null;
    if (!shop || shop.enabled === '0') fail(404, 'Shop not found', 'দোকান পাওয়া যায়নি');
    const cp = await resolveUserCoupon(uid, B.coupon, B.amount);
    const ref = await createPayment(uid, cp.total, String(B.note || ('Shop: ' + (shop.name || slug))).slice(0, 200), '', '', { storeId: B.storeId || '', coupon: cp.code, discount: cp.discount, customerName: B.customerName || '', customerPhone: B.customerPhone || '', source: 'shop-pay' });
    return { body: { ref, amount: cp.total, discount: cp.discount, checkoutUrl: origin(req) + '/p/' + ref } };
  }
  // --- ইউজার কুপন ---
  if (a0 === 'coupons' && a1 === 'apply' && m === 'POST') {
    await throttle(req, 'coupon', 30);
    let ownerUid = B.ownerUid || B.uid || '';
    if (!ownerUid && B.shopSlug) ownerUid = await R.get('shopslug:' + String(B.shopSlug).trim().toLowerCase());
    if (!ownerUid && B.invoiceRef) { const inv = await R.hgetall('invoice:' + String(B.invoiceRef).replace(/[^A-Z0-9]/gi, '')); if (inv) ownerUid = inv.uid; }
    if (!ownerUid) fail(422, 'Coupon owner not found (send shopSlug, invoiceRef or ownerUid)', 'কুপনের মালিক পাওয়া যায়নি (shopSlug, invoiceRef বা ownerUid দিন)');
    const amount = Number(B.amount);
    if (!isFinite(amount) || amount < 1) fail(422, 'Enter a valid amount first', 'আগে সঠিক পরিমাণ দিন');
    const cp = await resolveUserCoupon(ownerUid, B.code, amount);
    if (!cp.code) fail(422, 'Enter a coupon code', 'কুপন কোড দিন');
    return { body: { code: cp.code, discount: cp.discount, total: cp.total } };
  }
  if (a0 === 'coupons' && m === 'POST' && !a1) {
    const uid = needUser(req);
    const code = String(B.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 3 || code.length > 30) fail(422, 'Coupon code must be 3-30 characters (letters, numbers, - _)', 'কুপন কোড ৩-৩০ অক্ষরের হতে হবে (অক্ষর, সংখ্যা, - _)');
    const type = B.type === 'fixed' ? 'fixed' : 'percent';
    const value = Number(B.value);
    if (!isFinite(value) || value <= 0 || (type === 'percent' && value > 100)) fail(422, 'Coupon value is not valid', 'কুপনের মান সঠিক নয়');
    const cur = await R.hgetall('coupon:' + uid + ':' + code);
    const c = { code, uid: String(uid), type, value, minAmount: Math.max(0, Number(B.minAmount) || 0), maxUses: Math.max(0, Math.floor(Number(B.maxUses) || 0)), used: cur ? Number(cur.used || 0) : 0, expires: Number(B.expiresDays) > 0 ? Date.now() + Number(B.expiresDays) * 864e5 : 0, created: (cur && cur.created) || Date.now(), deleted: '' };
    await R.hset('coupon:' + uid + ':' + code, c); await R.sadd('user:' + uid + ':coupons', code);
    return { body: { coupon: pubCoupon(c) } };
  }
  if (a0 === 'coupons' && m === 'GET' && !a1) {
    const uid = needUser(req);
    const codes = await R.smembers('user:' + uid + ':coupons');
    const list = (await R.hgetallMany(codes.map(c => 'coupon:' + uid + ':' + c))).filter(x => x && x.deleted !== '1').map(pubCoupon);
    return { body: { coupons: list } };
  }
  if (a0 === 'coupons' && a1 === 'delete' && m === 'POST') {
    const uid = needUser(req);
    const code = String(B.code || '').trim().toUpperCase();
    const c = await R.hgetall('coupon:' + uid + ':' + code);
    if (!c) fail(404, 'Coupon not found', 'কুপন পাওয়া যায়নি');
    await R.hset('coupon:' + uid + ':' + code, { deleted: '1' }); await R.srem('user:' + uid + ':coupons', code);
    return { body: { ok: true } };
  }
  // --- রিফান্ড ---
  if (a0 === 'refunds' && m === 'POST' && !a1) {
    const uid = needUser(req);
    const p = await loadPay(B.ref); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    if (p.status !== 'paid') fail(422, 'Only a paid payment can be refunded', 'শুধু পরিশোধিত পেমেন্ট ফেরত দেওয়া যাবে');
    const amount = (B.amount === undefined || B.amount === '') ? Number(p.amount) : money(Number(B.amount));
    if (!isFinite(amount) || amount < 1 || amount > Number(p.amount)) fail(422, 'Refund amount must be between ৳1 and ৳' + Number(p.amount), 'ফেরতের পরিমাণ ৳১ থেকে ৳' + Number(p.amount) + '-এর মধ্যে হতে হবে');
    const id = await R.incr('seq:refund');
    const r = { id, ref: p.ref, uid: String(uid), amount, reason: String(B.reason || '').slice(0, 300), status: 'pending', note: '', created: Date.now() };
    await R.hset('refund:' + id, r); await R.zadd('user:' + uid + ':refunds', Date.now(), id); await R.zadd('refunds:all', Date.now(), id);
    await pushActivity('refund-request', p.ref + ' · ৳' + amount, uid);
    return { body: { refund: { ...r, id: String(id), amount: Number(amount) } } };
  }
  if (a0 === 'refunds' && m === 'GET' && !a1) {
    const uid = needUser(req);
    const ids = await R.zrevrange('user:' + uid + ':refunds', 0, 199);
    const list = (await R.hgetallMany(ids.map(i => 'refund:' + i))).filter(Boolean).map(r => ({ id: r.id, ref: r.ref, amount: Number(r.amount), reason: r.reason || '', status: r.status, note: r.note || '', created: Number(r.created) }));
    return { body: { refunds: list } };
  }
  // --- গ্রাহক ---
  if (a0 === 'customers' && m === 'GET') {
    const uid = needUser(req);
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, 999);
    const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    const invRefs = await R.zrevrange('user:' + uid + ':invoices', 0, 499);
    const invs = (await R.hgetallMany(invRefs.map(r => 'invoice:' + r))).filter(x => x && x.deleted !== '1');
    const map = new Map();
    const touch = (name, phone, at) => {
      const key = String(phone || '').replace(/\D/g, '').slice(-11) || String(name || '').trim().toLowerCase();
      if (!key) return null;
      if (!map.has(key)) map.set(key, { key, name: name || '', phone: phone || '', count: 0, total: 0, lastAt: 0 });
      const c = map.get(key);
      if (name && !c.name) c.name = name;
      if (phone && !c.phone) c.phone = phone;
      if (at > c.lastAt) c.lastAt = at;
      return c;
    };
    for (const p of pays) {
      if (['cancelled', 'expired'].includes(p.status)) continue;
      const c = touch(p.customerName || '', p.customerPhone || p.sender || '', Number(p.paidAt || p.created || 0));
      if (c) { c.count++; if (p.status === 'paid') c.total = money(c.total + Number(p.amount || 0)); }
    }
    for (const inv of invs) {
      const c = touch(inv.customer || '', inv.phone || '', Number(inv.created || 0));
      if (c && !pays.some(p => p.invoiceRef === inv.ref)) c.count++;
    }
    const customers = [...map.values()].sort((a, b) => b.total - a.total || b.lastAt - a.lastAt);
    return { body: { customers } };
  }
  // --- টিম ---
  if (a0 === 'team' && a1 === 'invite' && m === 'POST') {
    const uid = needUser(req);
    const email = String(B.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(422, 'Enter a valid team member email', 'টিম সদস্যের সঠিক ইমেইল দিন');
    const code = rand(6).toUpperCase();
    const role = ['view','cashier','manager'].includes(B.role) ? B.role : 'view';
    await R.hset('invite:' + code, { code, uid: String(uid), email, role, created: Date.now(), expires: Date.now() + 7 * 864e5 });
    await R.sadd('user:' + uid + ':invites', code);
    return { body: { code, inviteLink: origin(req) + '/app.html#/team/' + code, email, role } };
  }
  if (a0 === 'team' && m === 'GET' && !a1) {
    const uid = needUser(req);
    const emails = await R.smembers('user:' + uid + ':team');
    const members = (await R.hgetallMany(emails.map(e => 'teammember:' + uid + ':' + e))).filter(Boolean).map(x => ({ email: x.email, role: x.role || 'view', added: Number(x.added || 0) }));
    const codes = await R.smembers('user:' + uid + ':invites');
    const invites = (await R.hgetallMany(codes.map(c => 'invite:' + c))).filter(x => x && Number(x.expires || 0) > Date.now()).map(x => ({ code: x.code, email: x.email, role: x.role || 'view', created: Number(x.created), expires: Number(x.expires), inviteLink: origin(req) + '/app.html#/team/' + x.code }));
    return { body: { members, invites } };
  }
  if (a0 === 'team' && a1 === 'revoke' && m === 'POST') {
    const uid = needUser(req);
    const email = String(B.email || '').trim().toLowerCase();
    await R.del('teammember:' + uid + ':' + email); await R.srem('user:' + uid + ':team', email);
    const codes = await R.smembers('user:' + uid + ':invites');
    for (const c of codes) { const inv = await R.hgetall('invite:' + c); if (inv && inv.email === email) { await R.del('invite:' + c); await R.srem('user:' + uid + ':invites', c); } }
    return { body: { ok: true } };
  }
  if (a0 === 'team' && a1 === 'accept' && m === 'POST') {
    await throttle(req, 'teamaccept', 20);
    const code = String(B.code || '').trim().toUpperCase();
    const email = String(B.email || '').trim().toLowerCase();
    const inv = await R.hgetall('invite:' + code);
    if (!inv || Number(inv.expires || 0) < Date.now()) fail(404, 'Invite code is invalid or expired. Ask the account owner for a new invite.', 'আমন্ত্রণ কোড ভুল বা মেয়াদ শেষ। অ্যাকাউন্ট মালিকের কাছে নতুন আমন্ত্রণ চান।');
    if (!email || email !== inv.email) fail(422, 'Enter the email this invite was sent to', 'যে ইমেইলে আমন্ত্রণ পাঠানো হয়েছে সেটি দিন');
    const owner = await R.hgetall('user:' + inv.uid); if (!owner) fail(404, 'Account not found', 'অ্যাকাউন্ট পাওয়া যায়নি');
    await R.hset('teammember:' + inv.uid + ':' + email, { email, role: inv.role || 'view', added: Date.now() });
    await R.sadd('user:' + inv.uid + ':team', email);
    await R.del('invite:' + code); await R.srem('user:' + inv.uid + ':invites', code);
    return { body: { token: await signUser(inv.uid, { team: email, role: inv.role || 'view' }), role: inv.role || 'view', teamEmail: email, user: { name: owner.name, email: owner.email } } };
  }
  // --- রিমাইন্ডার ---
  if (a0 === 'reminders' && m === 'POST' && !a1) {
    const uid = needUser(req);
    let at = Number(B.at) || Date.parse(B.at || '') || 0;
    if (!at) fail(422, 'Enter a reminder date/time', 'রিমাইন্ডারের তারিখ/সময় দিন');
    const id = await R.incr('seq:reminder');
    const r = { id, uid: String(uid), ref: String(B.ref || '').replace(/[^A-Z0-9]/gi, ''), at, note: String(B.note || '').slice(0, 300), phone: String(B.phone || '').replace(/[^0-9+]/g, '').slice(0, 15), done: '', created: Date.now() };
    await R.hset('reminder:' + id, r); await R.zadd('user:' + uid + ':reminders', at, id); await R.sadd('reminders:all', id);
    return { body: { reminder: { id: String(id), ref: r.ref, at, note: r.note, phone: r.phone, done: false, due: at <= Date.now(), created: r.created } } };
  }
  if (a0 === 'reminders' && m === 'GET' && !a1) {
    const uid = needUser(req);
    const ids = await R.zrevrange('user:' + uid + ':reminders', 0, 199);
    const list = (await R.hgetallMany(ids.map(i => 'reminder:' + i))).filter(Boolean).map(r => ({ id: r.id, ref: r.ref || '', at: Number(r.at), note: r.note || '', phone: r.phone || '', done: r.done === '1', due: r.done !== '1' && Number(r.at) <= Date.now(), created: Number(r.created) })).sort((a, b) => a.at - b.at);
    return { body: { reminders: list } };
  }
  if (a0 === 'reminders' && a1 === 'done' && m === 'POST') {
    const uid = needUser(req);
    const r = await R.hgetall('reminder:' + String(B.id || '').replace(/\D/g, ''));
    if (!r || String(r.uid) !== String(uid)) fail(404, 'Reminder not found', 'রিমাইন্ডার পাওয়া যায়নি');
    await R.hset('reminder:' + r.id, { done: '1' }); return { body: { ok: true } };
  }
  if (a0 === 'reminders' && a1 === 'resend' && m === 'POST') {
    const uid = needUser(req);
    const rawRef = String(B.ref || '').replace(/[^A-Z0-9]/gi, '');
    let checkoutUrl = '', phone = String(B.phone || '').replace(/\D/g, '');
    const inv = await R.hgetall('invoice:' + rawRef);
    if (inv && inv.deleted !== '1' && String(inv.uid) === String(uid)) { checkoutUrl = origin(req) + '/i/' + inv.ref; if (!phone) phone = String(inv.phone || '').replace(/\D/g, ''); }
    else { const p = await loadPay(rawRef); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি'); checkoutUrl = origin(req) + '/p/' + p.ref; if (!phone) phone = String(p.customerPhone || p.sender || '').replace(/\D/g, ''); }
    if (phone.length < 10) fail(422, 'Enter the customer WhatsApp number', 'গ্রাহকের WhatsApp নম্বর দিন');
    if (phone.startsWith('0')) phone = '880' + phone.slice(1);
    const text = 'আসসালামু আলাইকুম, আপনার পেমেন্টটি বাকি আছে। এই লিংকে পেমেন্ট করুন: ' + checkoutUrl + ' (Hello, your payment is pending. Please pay here: ' + checkoutUrl + ')';
    return { body: { whatsappUrl: 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text), checkoutUrl } };
  }
  // --- রিপোর্ট ---
  if (a0 === 'reports' && m === 'GET') {
    const uid = needUser(req);
    const daysN = Math.min(90, Math.max(1, Number(q.days) || 7));
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, 999);
    const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    const days = [];
    for (let i = daysN - 1; i >= 0; i--) { const d0 = new Date(); d0.setHours(0, 0, 0, 0); d0.setDate(d0.getDate() - i); days.push({ date: d0.toISOString().slice(0, 10), ts: d0.getTime(), paidAmount: 0, paidCount: 0, failedCount: 0, createdCount: 0 }); }
    const inDay = (ts, d) => ts >= d.ts && ts < d.ts + 864e5;
    for (const p of pays) {
      const dc = days.find(d => inDay(Number(p.created || 0), d));
      if (dc) { dc.createdCount++; if (p.status === 'failed') dc.failedCount++; }
      if (p.status === 'paid') { const dp = days.find(d => inDay(Number(p.paidAt || p.created || 0), d)); if (dp) { dp.paidAmount = money(dp.paidAmount + Number(p.amount || 0)); dp.paidCount++; } }
    }
    const totals = days.reduce((a, d) => ({ paidAmount: money(a.paidAmount + d.paidAmount), paidCount: a.paidCount + d.paidCount, failedCount: a.failedCount + d.failedCount, createdCount: a.createdCount + d.createdCount }), { paidAmount: 0, paidCount: 0, failedCount: 0, createdCount: 0 });
    return { body: { days: days.map(({ ts, ...d }) => d), totals } };
  }
  // --- স্টোর ---
  if (a0 === 'stores' && m === 'POST' && !a1) {
    const uid = needUser(req);
    const name = String(B.name || '').trim().slice(0, 100);
    if (!name) fail(422, 'Enter a store name', 'স্টোরের নাম দিন');
    await enforceStoreLimit(uid);
    const id = await R.incr('seq:store');
    const st = { id, uid: String(uid), name, businessName: String(B.businessName || B.brandName || '').slice(0, 100), domain:String(B.domain||'').trim().slice(0,120), whatsapp:String(B.whatsapp||'').replace(/[^0-9+]/g,'').slice(0,15), supportEmail:String(B.supportEmail||'').trim().slice(0,100), logo:'', wallets: '{}', smsSenders: '[]', created: Date.now(), deleted: '' };
    await R.hset('store:' + id, st); await R.sadd('user:' + uid + ':stores', id);
    return { body: { store: pubStore(st) } };
  }
  if (a0 === 'stores' && m === 'GET' && !a1) {
    const uid = needUser(req);
    const ids = await R.smembers('user:' + uid + ':stores');
    const list = (await R.hgetallMany(ids.map(i => 'store:' + i))).filter(x => x && x.deleted !== '1').map(pubStore);
    return { body: { stores: list } };
  }
  if (a0 === 'stores' && a1 === 'save' && m === 'POST') {
    const uid = needUser(req);
    let st = null;
    if (B.id) st = await loadStore(uid, B.id);
    if (!st) await enforceStoreLimit(uid);
    const id = st ? st.id : await R.incr('seq:store');
    const upd = { id, uid: String(uid), deleted: '', created: (st && st.created) || Date.now() };
    if (B.name !== undefined) upd.name = String(B.name).trim().slice(0, 100);
    if (B.businessName !== undefined || B.brandName !== undefined) upd.businessName = String(B.businessName || B.brandName || '').trim().slice(0, 100);
    if (B.domain !== undefined) upd.domain = String(B.domain).trim().replace(/^https?:\/\//i,'').replace(/\/$/,'').slice(0,120);
    if (B.whatsapp !== undefined) upd.whatsapp = String(B.whatsapp).replace(/[^0-9+]/g,'').slice(0,15);
    if (B.supportEmail !== undefined) { const v=String(B.supportEmail).trim().slice(0,100); if(v&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) fail(422,'Support email is not valid','সাপোর্ট ইমেইল সঠিক নয়'); upd.supportEmail=v; }
    if (B.delLogo && st && st.logo) { await R.del('media:'+st.logo); upd.logo=''; }
    if (B.logo) { const lid=await saveImage(B.logo); if(st&&st.logo) await R.del('media:'+st.logo); upd.logo=lid; }
    if (B.wallets !== undefined) upd.wallets = JSON.stringify(sanitizeWallets(B.wallets));
    if (B.smsSenders !== undefined) upd.smsSenders = JSON.stringify(normalizeSmsSenders(B.smsSenders));
    if (!st && !upd.name) fail(422, 'Enter a store name', 'স্টোরের নাম দিন');
    await R.hset('store:' + id, upd); await R.sadd('user:' + uid + ':stores', id);
    return { body: { store: pubStore(await R.hgetall('store:' + id)) } };
  }
  if (a0 === 'stores' && a1 === 'delete' && m === 'POST') {
    const uid = needUser(req);
    const st = await loadStore(uid, B.id);
    await R.hset('store:' + st.id, { deleted: '1' }); await R.srem('user:' + uid + ':stores', st.id);
    return { body: { ok: true } };
  }
  // --- সাপোর্ট টিকিট ---
  if (a0 === 'tickets' && m === 'POST' && !a1) {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid) || {};
    const subject = String(B.subject || '').trim().slice(0, 150);
    const message = String(B.message || '').trim().slice(0, 3000);
    const category = ['general','payment','technical','billing','account','other'].includes(String(B.category||'').toLowerCase()) ? String(B.category).toLowerCase() : 'general';
    const priority = ['low','normal','high','urgent'].includes(String(B.priority||'').toLowerCase()) ? String(B.priority).toLowerCase() : 'normal';
    if (subject.length < 3) fail(422, 'Enter a ticket subject', 'টিকিটের বিষয় দিন');
    if (message.length < 5) fail(422, 'Write your message (at least 5 characters)', 'আপনার বার্তা লিখুন (কমপক্ষে ৫ অক্ষর)');
    const id = 'T' + rand(5).toUpperCase();
    const tk = { id, uid: String(uid), userName: us.businessName || us.name || '', userEmail: us.email || '', subject, category, priority, status: 'open',
      messages: JSON.stringify([{ from: 'user', name: us.businessName || us.name || '', text: message, at: Date.now() }]), created: Date.now(), updated: Date.now() };
    await R.hset('ticket:' + id, tk); await R.zadd('tickets:all', Date.now(), id); await R.zadd('user:' + uid + ':tickets', Date.now(), id);
    await pushActivity('ticket-open', id + ' · ' + subject, uid);
    return { body: { ticket: pubTicket(tk) } };
  }
  if (a0 === 'tickets' && m === 'GET' && !a1) {
    const uid = needUser(req);
    const ids = await R.zrevrange('user:' + uid + ':tickets', 0, 199);
    const list = (await R.hgetallMany(ids.map(i => 'ticket:' + i))).filter(Boolean).map(pubTicket);
    return { body: { tickets: list } };
  }
  if (a0 === 'tickets' && a1 === 'reply' && m === 'POST') {
    const uid = needUser(req);
    const tk = await R.hgetall('ticket:' + String(B.id || '').replace(/[^A-Za-z0-9]/g, ''));
    if (!tk || String(tk.uid) !== String(uid)) fail(404, 'Ticket not found', 'টিকিট পাওয়া যায়নি');
    const message = String(B.message || '').trim().slice(0, 3000);
    if (message.length < 2) fail(422, 'Write your reply', 'আপনার উত্তর লিখুন');
    const msgs = parseJ(tk.messages, []); msgs.push({ from: 'user', name: tk.userName || '', text: message, at: Date.now() });
    const status = B.close ? 'closed' : 'open';
    await R.hset('ticket:' + tk.id, { messages: JSON.stringify(msgs.slice(-100)), status, updated: Date.now() });
    return { body: { ticket: pubTicket({ ...tk, messages: JSON.stringify(msgs), status, updated: Date.now() }) } };
  }
  if (a0 === 'tickets' && a1 === 'close' && m === 'POST') {
    const uid = needUser(req);
    const tk = await R.hgetall('ticket:' + String(B.id || '').replace(/[^A-Za-z0-9]/g, ''));
    if (!tk || String(tk.uid) !== String(uid)) fail(404, 'Ticket not found', 'টিকিট পাওয়া যায়নি');
    await R.hset('ticket:' + tk.id, { status: 'closed', updated: Date.now() });
    return { body: { ok: true, ticket: pubTicket({ ...tk, status: 'closed' }) } };
  }
  // --- রেফারেল + অ্যাডমিন কুপন রিডিম ---
  if (a0 === 'referral' && m === 'GET') {
    const uid = needUser(req);
    const us = await R.hgetall('user:' + uid) || {};
    const code = await ensureRefCode(uid, us);
    const link = '/app.html#/register?ref=' + code;
    const g = await getGlobal(); const rt = await referralTree(uid, us); return { body: { code, link, url: origin(req) + link, referrals: Number(us.referralCount || 0), daysEarned: Number(us.referralDaysEarned || 0), earnings: Number(us.referralEarnings||0), commissionRates: referralRates(g), tree: rt.tree, levels: rt.levels, referralDays: Number(g.referralDays)||3, affiliateTerms: g.affiliateTerms||'', affiliateTermsBn: g.affiliateTermsBn||'', terms: g.affiliateTerms||'', termsBn: g.affiliateTermsBn||'', balance:money(Number(us.balance||0)), balanceUsd:Math.round((Number(us.balance||0)/usdRateOf(g))*100)/100, usdRate:usdRateOf(g), withdrawals:(await R.hgetallMany((await R.zrevrange('user:'+uid+':withdrawals',0,49)).map(i=>'withdraw:'+i))).filter(Boolean).map(pubWithdraw) } };
  }
  if (a0 === 'coupon' && a1 === 'redeem' && m === 'POST') {
    const uid = needUser(req);
    const code = String(B.code || '').trim().toUpperCase();
    const c = await R.hgetall('admincoupon:' + code);
    if (!c || c.deleted === '1') fail(404, 'Coupon not found', 'কুপন পাওয়া যায়নি');
    if (Number(c.expires) > 0 && Date.now() > Number(c.expires)) fail(410, 'This coupon has expired', 'এই কুপনের মেয়াদ শেষ');
    if (Number(c.maxUses || 0) > 0 && Number(c.used || 0) >= Number(c.maxUses)) fail(409, 'This coupon has reached its use limit', 'এই কুপনের ব্যবহারের সীমা শেষ');
    const usedBy = await R.smembers('admincoupon:' + code + ':users');
    if (usedBy.map(String).includes(String(uid))) fail(409, 'You have already used this coupon', 'আপনি এই কুপনটি আগেই ব্যবহার করেছেন');
    const us = await R.hgetall('user:' + uid) || {};
    let message, message_bn;
    if (c.type === 'discount') {
      await R.hset('user:' + uid, { planDiscount: Number(c.value || 0), planDiscountCode: code });
      message = 'Coupon applied: ' + Number(c.value || 0) + '% discount saved for your next plan.';
      message_bn = 'কুপন প্রয়োগ হয়েছে: পরের প্ল্যানে ' + Number(c.value || 0) + '% ছাড় সংরক্ষিত হয়েছে।';
    } else {
      const days = Math.max(1, Math.floor(Number(c.value || 0)));
      await R.hset('user:' + uid, { trialEnds: Math.max(Date.now(), Number(us.trialEnds || 0)) + days * 864e5 });
      message = 'Coupon applied: +' + days + ' trial day(s) added.';
      message_bn = 'কুপন প্রয়োগ হয়েছে: +' + days + ' দিন ট্রায়াল যোগ হয়েছে।';
    }
    if (B7) { const okUse = await B7.incrementCapped('admincoupon:' + code, 'used', Number(c.maxUses||0)); if (!okUse) fail(409, 'This coupon has reached its use limit', 'এই কুপনের ব্যবহারের সীমা শেষ'); } else await R.hset('admincoupon:' + code, { used: Number(c.used || 0) + 1 });
    await R.sadd('admincoupon:' + code + ':users', uid);
    return { body: { ok: true, code, type: c.type, value: Number(c.value || 0), message, message_bn } };
  }
  // --- চেকআউট: TrxID জমা + রসিদ ---
  if (a0 === 'payment' && a1 === 'trx' && m === 'POST') {
    await throttle(req, 'trx', 30);
    const p = await loadPay(B.ref);
    if (p.status === 'paid') return { body: { status: 'paid', ref: p.ref } };
    if (p.status === 'expired') fail(410, 'This payment link has expired. Ask the merchant for a new link.', 'এই পেমেন্ট লিংকের মেয়াদ শেষ। মার্চেন্টের কাছে নতুন লিংক চান।');
    if (!['created', 'verifying'].includes(p.status)) fail(409, 'This payment cannot be submitted now', 'এই পেমেন্ট এখন জমা দেওয়া যাবে না');
    let trx, snd;
    if (isCryptoKey(p.method || B.method)) {
      trx = String(B.trx || B.txid || B.txId || '').trim();
      if (!/^[A-Za-z0-9-]{6,80}$/.test(trx)) fail(422, 'Enter a valid TxID/TxHash (6-80 characters)', 'সঠিক TxID/TxHash দিন (৬-৮০ অক্ষর)');
      snd = String(B.sender || p.sender || '').trim().replace(/[<>"']/g, '').slice(0, 80);
    } else {
      trx = String(B.trx || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (trx && !/^[A-Z0-9]{6,20}$/.test(trx)) fail(422, 'Transaction ID is not valid — fix it or leave it empty (it is optional)', 'Transaction ID সঠিক নয় — ঠিক করুন অথবা ফাঁকা রাখুন (এটি ঐচ্ছিক)');
      snd = String(B.sender || p.sender || '').replace(/\D/g, '');
      const vmode2 = normVerifyMode(p.verifyMode, 'sender');
      if (vmode2 !== 'unique' && snd.length < 10) fail(422, 'Enter the number you sent the money from (required). Transaction ID is optional.', 'যে নম্বর থেকে টাকা পাঠিয়েছেন সেটি দিন (অবশ্যই দিতে হবে)। Transaction ID ঐচ্ছিক।');
      if (vmode2 === 'trx' && !trx && !p.trx) fail(422, 'Enter the Transaction ID (required for this merchant).', 'Transaction ID দিন (এই মার্চেন্টের জন্য অবশ্যই দিতে হবে)।');
    }
    if (V14 && trx) await V14.assertTrxFree(p.uid, trx, p.ref); // v14 TrxID shield
    const upd = { trx, status: 'verifying' }; if (snd) upd.sender = snd;
    await R.hset('payment:' + p.ref, upd); await R.sadd('pending', p.ref);
    await checkDupTrx({ ...p, ...upd }); await checkSenderSuspicious({ ...p, ...upd });
    await autoMatch();
    return { body: { status: (await R.hget('payment:' + p.ref, 'status')), ref: p.ref } };
  }
  if (a0 === 'payment' && a1 === 'receipt' && m === 'GET') {
    const p = await loadPay(q.ref);
    const us = await R.hgetall('user:' + p.uid) || {};
    const g = await getGlobal();
    return { body: { payment: pubPayPublic(p), merchant: { name: us.businessName || us.name || '', businessName: us.businessName || '', logo: us.logo ? '/api/media/' + us.logo : '', brandColor: us.brandColor || '' }, merchantName: us.businessName || us.name || '', site: siteName(g), receiptNo: 'RCPT-' + p.ref } };
  }


  if (a0 === 'crypto' && a1 === 'verify' && m === 'POST') {
    await throttle(req,'cryptoverify',30);
    const p=await loadPay(B.payment_id||B.paymentId||B.ref);
    if(!isCryptoKey(p.method)) fail(422,'This payment is not a crypto payment','এই পেমেন্টটি ক্রিপ্টো পেমেন্ট নয়');
    if(p.status==='paid') return { body:{ ok:true,status:'paid',verified:true,ref:p.ref } };
    if(!['created','verifying'].includes(p.status)) fail(409,'This payment cannot be verified now','এই পেমেন্ট এখন যাচাই করা যাবে না');
    const hash=String(B.tx_hash||B.txHash||B.txid||B.txId||B.hash||B.trx||B.order_id||B.orderId||'').trim();
    if(!/^[A-Za-z0-9-]{6,80}$/.test(hash)) fail(422,'Enter a valid TxHash / Order ID (6-80 characters)','সঠিক TxHash / Order ID দিন (৬-৮০ অক্ষর)');
    const network=String(B.network||p.cryptoNetwork||'').trim().slice(0,30);
    if (V14) await V14.assertTrxFree(p.uid, hash, p.ref); // v14 TrxID shield
    await R.hset('payment:'+p.ref,{trx:hash,cryptoNetwork:network,status:'verifying'}); await R.sadd('pending',p.ref);
    await checkDupTrx({...p,trx:hash});
    // on-chain auto-verify (TRON/BSC/ETH/Polygon public APIs); unsupported => honest manual
    let auto=null;
    if (B7) { try { auto = await B7.verifyCryptoTx({ network, coin:p.cryptoCoin||'USDT', txid:hash, address:p.cryptoAddress||p.receiverNumber||'', expectedAmount:Number(p.cryptoAmount||p.usdtAmount||0) }); } catch { auto=null; } }
    if (auto && auto.status==='confirmed' && auto.auto) {
      await R.hset('payment:'+p.ref,{cryptoAuto:'1',cryptoAutoDetail:String(auto.detail||'').slice(0,200)});
      const done=await finalize(p.ref,'paid','crypto-auto',hash);
      return { body:{ ok:true,status:done?'paid':'verifying',verified:!!done,manual:false,auto:true,ref:p.ref,message:done?'Payment confirmed automatically on-chain.':'On-chain transfer found; final confirmation pending.',message_bn:done?'পেমেন্ট on-chain অটো নিশ্চিত হয়েছে।':'On-chain ট্রান্সফার পাওয়া গেছে; চূড়ান্ত নিশ্চিতকরণ বাকি।' } };
    }
    await sendTelegram(p.uid,'Crypto payment pending verification\nRef: '+p.ref+'\nCoin: '+(p.cryptoCoin||'USDT')+' '+(p.cryptoAmount||p.usdtAmount||'')+'\nTxHash/Order ID: '+hash+(auto?'\nAuto-check: '+auto.status+' — '+(auto.detail||''):''));
    const autoMsg = auto && auto.auto ? ' Auto on-chain check: '+auto.status+'.' : ' Auto on-chain verification is not available for this network; the merchant verifies manually.';
    const autoMsgBn = auto && auto.auto ? ' অটো on-chain যাচাই: '+auto.status+'।' : ' এই নেটওয়ার্কে অটো on-chain যাচাই নেই; মার্চেন্ট হাতে যাচাই করবেন।';
    return { body:{ ok:true,status:'verifying',verified:false,manual:!(auto&&auto.auto),auto:!!(auto&&auto.auto),autoStatus:auto?auto.status:'unsupported',ref:p.ref,message:'Submitted for verification.'+autoMsg+' The payment is not confirmed yet.',message_bn:'যাচাইয়ের জন্য জমা হয়েছে।'+autoMsgBn+' পেমেন্ট এখনো নিশ্চিত হয়নি।' } };
  }
  // --- ম্যানুয়াল SMS (Stored Data) + Telegram + Wallet + Quick link + Store API key ---
  if (a0 === 'sms' && a1 === 'manual' && m === 'POST') {
    const uid = needUser(req); const text = String(B.text || B.message || B.sms || '').trim();
    if (text.length < 10) fail(422,'Paste the full SMS text','পুরো SMS লেখাটি বসান');
    const gateway = String(B.gateway || B.method || '').trim().toLowerCase().slice(0,30);
    const r = await storeSms({ id:'', uid:String(uid) }, text, { manual:true, gateway });
    if (r.ignored) fail(422,'Could not read amount from this SMS. Paste the full money-received SMS.','এই SMS থেকে পরিমাণ পড়া যায়নি। টাকা পাওয়ার পুরো SMS বসান।');
    let status=''; if (r.matchedRef) status = await R.hget('payment:'+r.matchedRef,'status') || '';
    return { body: { ok:true, id:r.id, parsed:r.parsed, matched:r.matched, matchedRef:r.matchedRef||'', status } };
  }
  if (a0 === 'sms' && a1 === 'stored' && m === 'GET') {
    const uid = needUser(req); await autoMatch();
    let ids = await R.lrange('user:'+uid+':received',0,499);
    if (!ids.length) { const all = await R.lrange('received:all',0,99); const recs=(await R.hgetallMany(all.map(i=>'received:'+i))).filter(x=>x&&String(x.uid)===String(uid)); ids=recs.map(x=>x.id); }
    let list = (await R.hgetallMany(ids.map(i=>'received:'+i))).filter(Boolean);
    if (q.gateway) list=list.filter(x=>(x.gateway||'')===String(q.gateway).toLowerCase());
    if (q.q) { const n=String(q.q).toLowerCase(); list=list.filter(x=>[x.raw,x.sender,x.trx,x.gateway,x.matched].join(' ').toLowerCase().includes(n)); }
    const _st=await smsStates(uid,list); return { body: { items:list.slice(0,200).map((x,i)=>({id:x.id,amount:Number(x.amount),sender:x.sender||'',trx:x.trx||'',gateway:x.gateway||'',source:x.source||'device',matched:x.matched||'',raw:x.raw||'',created:Number(x.created||0),state:_st[i].state,reason:_st[i].reason,reasonBn:_st[i].reasonBn,reasonEn:_st[i].reasonEn})) } };
  }
  if (a0 === 'telegram' && a1 === 'test' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:'+uid)||{};
    if (!us.telegramBotToken || !us.telegramChatId) fail(422,'Set Telegram bot token and chat ID in Settings first','আগে সেটিংসে Telegram bot token ও chat ID বসান');
    const r = await sendTelegram(uid,'' + siteName(await getGlobal()) + ' test notification\nTelegram notifications are working.');
    if (!r.ok) fail(502,'Telegram test failed. Check bot token/chat ID and that you started the bot.','Telegram টেস্ট ব্যর্থ। Bot token/chat ID দেখুন এবং বটটি start করেছেন কিনা নিশ্চিত করুন।');
    return { body:{ ok:true } };
  }
  if (a0 === 'wallet' && m === 'GET' && !a1) {
    const uid = needUser(req); const us = await R.hgetall('user:'+uid)||{};
    const ledger=(await R.lrange('walletledger:'+uid,0,99)).map(x=>parseJ(x,null)).filter(Boolean);
    const tids=await R.zrevrange('user:'+uid+':topups',0,49);
    const topups=(await R.hgetallMany(tids.map(i=>'topup:'+i))).filter(Boolean).map(x=>({id:x.id,amount:Number(x.amount),status:x.status,ref:x.ref||'',created:Number(x.created||0)}));
    const gW=await getGlobal(); return { body:{ balance:money(Number(us.balance||0)), balanceUsd:Math.round((Number(us.balance||0)/usdRateOf(gW))*100)/100, usdRate:usdRateOf(gW), ledger, topups, tutorialUrl:gW.addFundTutorialUrl||'', tutorialVideos:tutorialList(gW), quickAmounts:[100,500,1000,5000], quickAmountsUsd:[1,5,10,20,50] } };
  }
  if (a0 === 'wallet' && a1 === 'topup' && m === 'POST') {
    const uid = needUser(req); const gT=await getGlobal(); const currency=String(B.currency||'BDT').toUpperCase()==='USD'?'USD':'BDT';
    const amountUsd=currency==='USD'?money(Number(B.amountUsd||B.amount)):0;
    const amount=currency==='USD'?money(amountUsd*usdRateOf(gT)):money(Number(B.amount));
    if(currency==='USD'&&(!isFinite(amountUsd)||amountUsd<1||amountUsd>10000)) fail(422,'USD top-up must be $1-10,000','USD টপ-আপ $১-১০,০০০ হতে হবে');
    if(!isFinite(amount)||amount<10||amount>500000) fail(422,'Top-up amount must be ৳10-500,000','টপ-আপ পরিমাণ ৳১০-৫,০০,০০০ হতে হবে');
    const id=await R.incr('seq:topup');
    await R.hset('topup:'+id,{id,uid:String(uid),amount,currency,amountUsd,usdRate:usdRateOf(gT),status:'pending',credited:'',ref:'',created:Date.now()});
    await R.zadd('user:'+uid+':topups',Date.now(),id); await R.zadd('topups:all',Date.now(),id);
    let ref='',checkoutUrl='';
    try{ ref=await createPayment(uid,amount,'Add Funds top-up','','',{purpose:'wallet_topup',topupId:String(id),source:'wallet-topup'});
      await R.hset('topup:'+id,{ref}); checkoutUrl=origin(req)+'/p/'+ref;
    }catch(e){ /* trial/plan শেষ থাকলে checkout ছাড়াই অনুরোধ থাকবে, admin approve করতে পারবেন */ }
    await pushActivity('wallet-topup','৳'+amount,uid);
    return { body:{ ok:true,id:String(id),amount,currency,amountUsd,usdRate:usdRateOf(gT),status:'pending',ref,checkoutUrl,checkout_url:checkoutUrl,message:checkoutUrl?'Pay at checkout; balance is added automatically after payment.':'Top-up request saved. Admin will approve it.'} };
  }
  if (a0 === 'plan' && a1 === 'buy-balance' && m === 'POST') {
    const uid=needUser(req); const plan=String(B.plan||'');
    if(!['starter','pro','business'].includes(plan)) fail(422,'Choose Starter, Pro or Business','Starter, Pro বা Business বাছুন');
    const g=await getGlobal(); const us=await R.hgetall('user:'+uid)||{};
    let price=planPrices(g)[plan]; const disc=Number(us.planDiscount||0);
    if(disc>0) price=money(price*(100-Math.min(100,disc))/100);
    if(money(Number(us.balance||0))<price) fail(402,'Insufficient wallet balance. Add funds first (need ৳'+price+').','ওয়ালেট ব্যালেন্স যথেষ্ট নয়। আগে Add Funds করুন (লাগবে ৳'+price+')।');
    const e=await walletLedger(uid,'plan',-price,'Plan purchase: '+plan,'');
    const base=Math.max(Date.now(),Number(us.planExpires||0)>Date.now()&&us.plan===plan?Number(us.planExpires):Date.now());
    const expires=base+30*864e5;
    await R.hset('user:'+uid,{plan,planExpires:expires,planRequest:'',planDiscount:'',planDiscountCode:''});
    await pushNotif(uid,'plan','Plan activated: '+plan,'প্ল্যান চালু হয়েছে: '+plan,'30 days · ৳'+price);
    await sendTelegram(uid,'Plan activated: '+plan+'\nPaid from wallet: ৳'+price);
    const referralCommission=await creditReferralCommission(uid,price,plan);
    return { body:{ ok:true,plan,price,balance:e.balanceAfter,planExpires:expires,referralCommission } };
  }
  if (a0 === 'links' && a1 === 'quick' && m === 'POST') {
    const uid=needUser(req);
    if (B.amount!==undefined && B.amount!=='') {
      if (B.storeId||B.store_id) await loadStore(uid,B.storeId||B.store_id);
      const ref=await createPayment(uid,B.amount,B.note||'Quick payment link','','',{storeId:B.storeId||B.store_id||'',source:'quick-link'});
      return { body:{ ok:true,ref,link:origin(req)+'/p/'+ref,checkoutUrl:origin(req)+'/p/'+ref } };
    }
    const shop=await R.hgetall('shop:'+uid);
    if(!shop||!shop.slug) fail(422,'Create your payment page (shop slug) first, or enter an amount for a quick link','আগে পেমেন্ট পেজ (shop slug) তৈরি করুন, অথবা পরিমাণ দিয়ে quick link বানান');
    return { body:{ ok:true,link:origin(req)+'/s/'+shop.slug,checkoutUrl:origin(req)+'/s/'+shop.slug } };
  }
  if (a0 === 'links' && m === 'GET' && !a1) {
    const uid=needUser(req); const links=[];
    const shop=await R.hgetall('shop:'+uid);
    if(shop&&shop.slug) links.push({type:'shop',label:shop.name||shop.slug,link:origin(req)+'/s/'+shop.slug});
    const refs=await R.zrevrange('user:'+uid+':payments',0,49);
    (await R.hgetallMany(refs.map(r=>'payment:'+r))).filter(Boolean).forEach(p=>links.push({type:'payment',ref:p.ref,amount:Number(p.amount),status:p.status,link:origin(req)+'/p/'+p.ref,created:Number(p.created||0)}));
    return { body:{ links } };
  }
  if (a0 === 'stores' && a1 === 'apikey' && m === 'POST') {
    const uid=needUser(req); const st=await loadStore(uid,B.id);
    if (B.action==='revoke') { if(st.apiKeyHash) await R.del('storeapikeyhash:'+st.apiKeyHash);
      await R.hset('store:'+st.id,{apiKeyHash:'',apiKeyLast4:''}); return { body:{ ok:true,revoked:true } }; }
    if(st.apiKeyHash) await R.del('storeapikeyhash:'+st.apiKeyHash);
    const key='sk_'+rand(20);
    await R.set('storeapikeyhash:'+sha(key),String(st.id));
    await R.hset('store:'+st.id,{apiKeyHash:sha(key),apiKeyLast4:key.slice(-4)});
    return { body:{ ok:true,apiKey:key,storeId:String(st.id),note:'Save this store API key now. It is shown only once.' } };
  }

  // --- ই-স্টোর লাইট: পণ্য + অর্ডার (৩০ দিন retention) ---
  if (a0 === 'estore' && a1 === 'products' && m === 'GET') {
    const uid=needUser(req); const ids=await R.smembers('user:'+uid+':products');
    const products=(await R.hgetallMany(ids.map(i=>'product:'+i))).filter(x=>x&&x.deleted!=='1').map(pubProduct);
    return { body:{ products, retentionNote:'Product/order data is kept for 30 days.', retentionNoteBn:'পণ্য/অর্ডারের তথ্য ৩০ দিন রাখা হয়।' } };
  }
  if (a0 === 'estore' && a1 === 'products' && m === 'POST') {
    const uid=needUser(req); const name=String(B.name||'').trim().slice(0,120); const price=money(Number(B.price));
    if(!name) fail(422,'Enter product name','পণ্যের নাম দিন');
    if(!isFinite(price)||price<1||price>500000) fail(422,'Product price must be ৳1-500,000','পণ্যের দাম ৳১-৫,০০,০০০ হতে হবে');
    let id=String(B.id||'').replace(/\D/g,''); let cur=null;
    if(id){ cur=await R.hgetall('product:'+id); if(!cur||String(cur.uid)!==String(uid)) fail(404,'Product not found','পণ্য পাওয়া যায়নি'); }
    else id=String(await R.incr('seq:product'));
    let image=(cur&&cur.image)||'';
    if(B.image){ const nid=await saveImage(B.image); if(image) await R.del('media:'+image); image=nid; }
    if(B.delImage&&image){ await R.del('media:'+image); image=''; }
    const stock=(B.stock===undefined||B.stock===''||B.stock===null)?'':String(Math.max(0,Math.floor(Number(B.stock)||0)));
    const prod={id,uid:String(uid),name,desc:String(B.desc||'').trim().slice(0,1000),price,stock,image,enabled:(B.enabled===false||B.enabled==='0')?'0':'1',deleted:'',created:(cur&&cur.created)||Date.now(),updated:Date.now()};
    await R.hset('product:'+id,prod); await R.sadd('user:'+uid+':products',id);
    return { body:{ ok:true,product:pubProduct(prod) } };
  }
  if (a0 === 'estore' && a1 === 'products' && seg[2]==='delete' && m === 'POST') {
    const uid=needUser(req); const id=String(B.id||'').replace(/\D/g,''); const cur=await R.hgetall('product:'+id);
    if(!cur||String(cur.uid)!==String(uid)) fail(404,'Product not found','পণ্য পাওয়া যায়নি');
    await R.hset('product:'+id,{deleted:'1',enabled:'0'}); await R.srem('user:'+uid+':products',id);
    return { body:{ ok:true } };
  }
  if (a0 === 'estore' && a1 === 'order' && m === 'POST') {
    await throttle(req,'estoreorder',30);
    const slug=String(B.slug||'').trim().toLowerCase(); const uid=await R.get('shopslug:'+slug);
    const shop=uid?await R.hgetall('shop:'+uid):null;
    if(!shop||shop.enabled==='0') fail(404,'Shop not found','দোকান পাওয়া যায়নি');
    const pid=String(B.productId||B.product_id||'').replace(/\D/g,''); const prod=await R.hgetall('product:'+pid);
    if(!prod||prod.deleted==='1'||prod.enabled==='0'||String(prod.uid)!==String(uid)) fail(404,'Product not found','পণ্য পাওয়া যায়নি');
    const qty=Math.min(100,Math.max(1,Math.floor(Number(B.qty||1)||1)));
    if(prod.stock!==''&&prod.stock!==undefined&&Number(prod.stock)<qty) fail(409,'Not enough stock','যথেষ্ট স্টক নেই');
    const amount=money(Number(prod.price)*qty);
    const oid=String(await R.incr('seq:estoreorder'));
    const order={id:oid,uid:String(uid),productId:pid,productName:prod.name,qty,amount,status:'pending',paymentRef:'',customerName:String(B.customerName||'').slice(0,100),customerPhone:String(B.customerPhone||'').replace(/[^0-9+]/g,'').slice(0,15),customerEmail:String(B.customerEmail||'').trim().toLowerCase().slice(0,100),created:Date.now(),expiresAt:Date.now()+30*864e5,updated:Date.now()};
    await R.hset('estoreorder:'+oid,order); await R.zadd('user:'+uid+':estoreorders',Date.now(),oid);
    const cp=await resolveUserCoupon(uid,B.coupon,amount);
    const ref=await createPayment(uid,cp.total,'E-store order: '+prod.name+' x'+qty,'','',{estoreOrderId:oid,productId:pid,coupon:cp.code,discount:cp.discount,customerName:order.customerName,customerPhone:order.customerPhone,customerEmail:order.customerEmail,source:'estore-order',metadata:{estoreOrderId:oid,productId:pid,qty}});
    await R.hset('estoreorder:'+oid,{paymentRef:ref});
    if(prod.stock!==''&&prod.stock!==undefined) await R.hset('product:'+pid,{stock:String(Math.max(0,Number(prod.stock)-qty))});
    return { body:{ ok:true,order:pubOrder({...order,paymentRef:ref}),ref,amount:cp.total,discount:cp.discount,checkoutUrl:origin(req)+'/p/'+ref,retentionNote:'Order data is kept for 30 days.',retentionNoteBn:'অর্ডারের তথ্য ৩০ দিন রাখা হয়।'} };
  }
  if (a0 === 'estore' && a1 === 'orders' && m === 'GET') {
    const uid=needUser(req); const ids=await R.zrevrange('user:'+uid+':estoreorders',0,199);
    let orders=(await R.hgetallMany(ids.map(i=>'estoreorder:'+i))).filter(Boolean);
    const now=Date.now(); const alive=[];
    for(const o of orders){ if(Number(o.expiresAt||0)>0&&now>Number(o.expiresAt)){ await R.del('estoreorder:'+o.id); await R.zrem('user:'+uid+':estoreorders',o.id); } else alive.push(o); }
    return { body:{ orders:alive.map(pubOrder), retentionDays:30 } };
  }
  // --- অ্যাফিলিয়েট উইথড্র ---
  if (a0 === 'affiliate' && a1 === 'withdraw' && m === 'POST') {
    const uid=needUser(req); const amount=money(Number(B.amount));
    const method=String(B.method||'').toLowerCase();
    if(!['bkash','nagad','rocket','upay','binance','crypto'].includes(method)) fail(422,'Choose bKash, Nagad, Rocket, Upay, Binance or Crypto','bKash, Nagad, Rocket, Upay, Binance বা Crypto বাছুন');
    const account=String(B.account||'').trim().slice(0,160);
    if(account.length<4) fail(422,'Enter the account number / UID / address','অ্যাকাউন্ট নম্বর / UID / ঠিকানা দিন');
    if(!isFinite(amount)||amount<10||amount>500000) fail(422,'Withdraw amount must be ৳10-500,000','উইথড্র পরিমাণ ৳১০-৫,০০,০০০ হতে হবে');
    const us=await R.hgetall('user:'+uid)||{};
    if(money(Number(us.balance||0))<amount) fail(402,'Insufficient balance for withdrawal','উইথড্রর জন্য ব্যালেন্স যথেষ্ট নয়');
    const id=String(await R.incr('seq:withdraw'));
    await walletLedger(uid,'affiliate-withdraw-hold',-amount,'Affiliate withdraw hold ('+method+')',id);
    const w={id,uid:String(uid),amount,method,account,network:String(B.network||'').trim().slice(0,40),status:'pending',note:'',created:Date.now(),updated:Date.now()};
    await R.hset('withdraw:'+id,w); await R.zadd('user:'+uid+':withdrawals',Date.now(),id); await R.zadd('withdrawals:all',Date.now(),id);
    await pushActivity('affiliate-withdraw','৳'+amount+' '+method,uid);
    return { body:{ ok:true,withdrawal:pubWithdraw(w),balance:money(Number((await R.hgetall('user:'+uid)||{}).balance||0)) } };
  }
  if (a0 === 'affiliate' && a1 === 'withdrawals' && m === 'GET') {
    const uid=needUser(req); const ids=await R.zrevrange('user:'+uid+':withdrawals',0,99);
    const list=(await R.hgetallMany(ids.map(i=>'withdraw:'+i))).filter(Boolean).map(pubWithdraw);
    const us=await R.hgetall('user:'+uid)||{}; const g=await getGlobal();
    return { body:{ withdrawals:list,balance:money(Number(us.balance||0)),balanceUsd:Math.round((Number(us.balance||0)/usdRateOf(g))*100)/100,usdRate:usdRateOf(g),methods:['bkash','nagad','rocket','upay','binance','crypto'] } };
  }
  if (a0 === 'tutorials' && m === 'GET') { const g=await getGlobal(); return { body:{ tutorialVideos:tutorialList(g),addFundTutorialUrl:g.addFundTutorialUrl||'' } }; }
  // --- অ্যাডমিন ---
  if (a0 === 'admin') {
    if (a1 === 'login' && m !== 'POST') { const e = new HttpError(405, 'Use POST for admin login', 'অ্যাডমিন লগইনের জন্য POST ব্যবহার করুন'); e.code = 'METHOD_NOT_ALLOWED'; throw e; }
    if (a1 === 'login' && m === 'POST') {
      await throttle(req, 'admin', 10);
      if (!ENV.SESSION_SECRET && ENV.LOCAL_TEST !== '1') fail(503, 'SESSION_SECRET is not set on the server. Set it in Vercel Environment Variables, then redeploy.', 'সার্ভারে SESSION_SECRET সেট করা হয়নি। Vercel Environment Variables-এ বসিয়ে আবার deploy করুন।');
      if (!R.configured() && ENV.LOCAL_TEST !== '1') fail(503, 'Database is not configured: set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL + KV_REST_API_TOKEN) in Vercel, then redeploy.', 'ডাটাবেস সেট করা হয়নি: Vercel-এ UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (অথবা KV_REST_API_URL + KV_REST_API_TOKEN) বসিয়ে আবার deploy করুন।');
      // Password-only admin login (no email/username): super admin password first,
      // then any support/super admin account whose password matches.
      const adminPass = String(B.password || B.pass || '');
      if (!(ENV.ADMIN_PASSWORD && same(adminPass, ENV.ADMIN_PASSWORD))) {
        const emails = await R.smembers('adminaccts');
        const accts = (await R.hgetallMany(emails.map(e => 'adminacct:' + e))).filter(Boolean);
        const acct = accts.find(x => x.pass && checkPass(adminPass, x.pass));
        if (acct) {
          const role = acct.role === 'super' ? 'super' : 'support';
          if (role === 'super' && ENV.ADMIN_TOTP_SECRET && !totpOk(ENV.ADMIN_TOTP_SECRET, B.totp)) fail(401, 'Wrong or missing 2FA code (6 digits from your authenticator app)', '2FA কোড ভুল বা দেওয়া হয়নি (authenticator app-এর ৬ সংখ্যা দিন)');
          await audit('admin-login', acct.email + ' ' + role); await pushActivity('admin-login', acct.email + ' (' + role + ')', '');
          return { body: { token: sign({ a: 1, role, email: acct.email, name: acct.name || '' }, 4 * 3600), expiresInHours: 4, role, email: acct.email, name: acct.name || '' } };
        }
      }
      if (!ENV.ADMIN_PASSWORD) fail(503, 'Admin password is not set on the server. Set ADMIN_PASSWORD in Vercel Environment Variables, then redeploy.', 'সার্ভারে অ্যাডমিন পাসওয়ার্ড সেট করা হয়নি। Vercel Environment Variables-এ ADMIN_PASSWORD বসিয়ে আবার deploy করুন।');
      if (!same(B.password || B.pass || '', ENV.ADMIN_PASSWORD)) { await audit('admin-login-failed', ''); fail(401, 'Wrong admin password', 'অ্যাডমিন পাসওয়ার্ড ভুল'); }
      const _g5 = await getGlobal(); if (_g5.d5force2fa === '1' && !ENV.ADMIN_TOTP_SECRET) fail(503, 'Admin 2FA is forced but ADMIN_TOTP_SECRET is not set on the server. Set it in Vercel Environment Variables, then redeploy.', 'অ্যাডমিন 2FA বাধ্যতামূলক কিন্তু সার্ভারে ADMIN_TOTP_SECRET সেট নেই। Vercel Environment Variables-এ বসিয়ে আবার deploy করুন।');
      if (ENV.ADMIN_TOTP_SECRET && !totpOk(ENV.ADMIN_TOTP_SECRET, B.totp)) fail(401, 'Wrong or missing 2FA code (6 digits from your authenticator app)', '2FA কোড ভুল বা দেওয়া হয়নি (authenticator app-এর ৬ সংখ্যা দিন)');
      await audit('admin-login', 'super'); await pushActivity('admin-login', 'super', '');
      return { body: { token: sign({ a: 1, role: 'super' }, 4 * 3600), expiresInHours: 4, role: 'super' } };
    }
    if (!['overview', 'act', 'plan', 'user-delete', 'auto', 'test', 'methods', 'method-save', 'method-add', 'method-delete', 'export', 'settings', 'user-detail', 'user-suspend', 'user-trial', 'user-apikey-reset', 'payments', 'contact-status', 'audit', 'export-csv', 'coupons', 'refunds', 'suspicious', 'backup-restore', 'admins', 'activity', 'expiring', 'referrals', 'wallet-adjust', 'topups', 'tickets', 'withdrawals', 'live', 'impersonate', 'bulk', 'flags', 'fraud', 'health-check', 'backup-auto', 'backups'].includes(a1)) { const e = new HttpError(404, 'Admin option not found: /api/admin/' + a1, 'অ্যাডমিন অপশন পাওয়া যায়নি: /api/admin/' + a1); e.code = 'ROUTE_NOT_FOUND'; throw e; }
    const adminAuth = needAdmin(req);
    if (adminAuth.role === 'support' && m === 'POST' && !(a1 === 'act' || (a1 === 'refunds' && seg[2] === 'act') || a1 === 'contact-status' || a1 === 'tickets'))
      fail(403, 'Support admins can view and act on payments/refunds only. This change needs a super admin.', 'সাপোর্ট অ্যাডমিন শুধু দেখতে এবং পেমেন্ট/রিফান্ডে সিদ্ধান্ত নিতে পারবেন। এই পরিবর্তনে সুপার অ্যাডমিন লাগবে।');
    const ms = await methodsAll(); const names = Object.fromEntries(ms.map(x => [x.key, x.name]));
    if (a1 === 'overview' && m === 'GET') {
      await autoMatch();
      const pend = (await R.hgetallMany((await R.smembers('pending')).map(r => 'payment:' + r))).filter(Boolean).sort((a, b) => a.created - b.created);
      const res = (await R.hgetallMany((await R.lrange('results', 0, 14)).map(r => 'payment:' + r))).filter(Boolean);
      const userIds = await R.smembers('users:all');
      const users = (await R.hgetallMany(userIds.map(i => 'user:' + i))).filter(Boolean).map(us => { const ps = planState(us); return { id: us.id, name: us.name, email: us.email, phone: us.phone || '', businessName: us.businessName || '', verified: isVerified(us), suspended: us.suspended === '1', plan: ps.plan, planLabel: ps.label, planActive: ps.active, planExpires: ps.expires, planRequest: us.planRequest || '', created: Number(us.created || 0) }; }).sort((a, b) => b.created - a.created);
      const codes = []; if (adminAuth.role !== 'support') { /* codes super-only */ }
      for (const us of (adminAuth.role === 'support' ? [] : users)) { if (emailVerificationOn() && !us.verified) { const c = await R.get('admincode:' + us.email); if (c) codes.push({ email: us.email, code: c, type: 'verify' }); } const rt = await R.get('adminreset:' + us.email); if (rt) codes.push({ email: us.email, code: rt, type: 'reset' }); }
      const contacts = (await R.hgetallMany((await R.lrange('contacts:all', 0, 49)).map(i => 'contact:' + i))).filter(Boolean);
      const auditLog = (await R.lrange('admin:audit', 0, 99)).map(x => parseJ(x, null)).filter(Boolean);
      const g = await getGlobal();
      const allPays = [];
      for (const us of users) { const refs = await R.zrevrange('user:' + us.id + ':payments', 0, 199); const ps2 = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean); ps2.forEach(x => allPays.push({ ...pubPay(x), uid: us.id, userEmail: us.email, userName: us.businessName || us.name })); }
      allPays.sort((a, b) => b.created - a.created);
      const today0 = new Date(); today0.setHours(0,0,0,0);
      const stats = { users: users.length, trialUsers: users.filter(u => u.plan === 'trial' && u.planActive).length, paidUsers: users.filter(u => u.planActive && u.plan !== 'trial').length,
        paymentsToday: allPays.filter(x => x.created >= today0.getTime()).length, paymentsTotal: allPays.length,
        paidAmount: allPays.filter(x => x.status === 'paid').reduce((a, x) => a + x.amount, 0),
        paidToday: allPays.filter(x => x.status === 'paid' && (x.paidAt || x.created) >= today0.getTime()).reduce((a, x) => a + x.amount, 0),
        pending: pend.length, suspended: users.filter(u => u.suspended).length };
      const chartDays = []; for (let i = 13; i >= 0; i--) { const d0 = new Date(); d0.setHours(0,0,0,0); d0.setDate(d0.getDate() - i); chartDays.push({ date: d0.toISOString().slice(0,10), ts: d0.getTime(), amount: 0, count: 0 }); }
      allPays.forEach(x => { if (x.status === 'paid') { const day = chartDays.find(d => (x.paidAt || x.created) >= d.ts && (x.paidAt || x.created) < d.ts + 864e5); if (day) { day.amount += x.amount; day.count++; } } });
      return { body: { names, pending: pend.map(pubPay), results: res.map(pubPay), users, codes, contacts, audit: auditLog, stats, chart: chartDays, payments: allPays.slice(0, 200), global: { ...g, banglaQr: g.banglaQr ? '/api/media/' + g.banglaQr : '', prices: planPrices(g) } } };
    }
    if (a1 === 'act' && m === 'POST') { const p = await loadPay(B.ref); const done = await finalize(p.ref, B.act === 'paid' ? 'paid' : 'failed', 'admin', B.trx || '', B.note); await audit('payment-' + (B.act === 'paid' ? 'approve' : 'reject'), p.ref + (B.note ? ' · ' + B.note : '')); return { body: { ok: true, done } }; }
    if (a1 === 'plan' && m === 'POST') {
      const plan = String(B.plan || ''); if (!['starter', 'pro', 'business'].includes(plan)) fail(422, 'Choose Starter, Pro or Business', 'Starter, Pro বা Business বাছুন');
      const days = Math.min(366, Math.max(1, Number(B.days || 30) || 30));
      let uid = B.id ? String(B.id) : await R.get('email:' + String(B.email || '').trim().toLowerCase());
      const us = uid ? await R.hgetall('user:' + uid) : null; if (!us) fail(404, 'User not found', 'ইউজার পাওয়া যায়নি');
      const base = Math.max(Date.now(), Number(us.planExpires || 0) > Date.now() && us.plan === plan ? Number(us.planExpires) : Date.now());
      await R.hset('user:' + uid, { plan, planExpires: base + days * 864e5, planRequest: '' });
      await audit('plan-activate', us.email + ' ' + plan + ' ' + days + 'd'); await pushNotif(uid, 'plan', 'Plan activated: ' + plan, 'প্ল্যান চালু হয়েছে: ' + plan, days + ' days');
      return { body: { ok: true, email: us.email, plan, planExpires: base + days * 864e5 } };
    }
    if (a1 === 'user-delete' && m === 'POST') {
      let uid = B.id ? String(B.id) : await R.get('email:' + String(B.email || '').trim().toLowerCase());
      const us = uid ? await R.hgetall('user:' + uid) : null; if (!us) fail(404, 'User not found', 'ইউজার পাওয়া যায়নি');
      if (us.apiKeyHash) await R.del('apikeyhash:' + us.apiKeyHash);
      if (us.apiKey) await R.del('apikey:' + us.apiKey);
      const storeIdsDel = await R.smembers('user:' + uid + ':stores');
      for (const sid2 of storeIdsDel) { const st2=await R.hgetall('store:'+sid2); if(st2&&st2.apiKeyHash) await R.del('storeapikeyhash:'+st2.apiKeyHash); await R.del('store:'+sid2); }
      await R.del('user:' + uid + ':stores', 'user:' + uid + ':team');
      const devIds = await R.smembers('user:' + uid + ':devices');
      for (const did of devIds) { const d = await R.hgetall('device:' + did); if (d) { if (d.apiKeyHash) await R.del('devkeyhash:' + d.apiKeyHash); if (d.apiKey) await R.del('devkey:' + d.apiKey); await R.del('device:' + did); await R.srem('devices:all', did); } }
      await R.del('email:' + us.email, 'user:' + uid, 'user:' + uid + ':devices', 'user:' + uid + ':payments', 'unmatched:' + uid, 'rot:' + uid, 'admincode:' + us.email, 'adminreset:' + us.email);
      await R.srem('users:all', uid);
      await audit('user-delete', us.email);
      return { body: { ok: true, email: us.email } };
    }
    if (a1 === 'settings' && m === 'GET') { const g = await getGlobal(); return { body: { global: { ...g, banglaQr: g.banglaQr ? '/api/media/' + g.banglaQr : '', prices: planPrices(g), planLimits: planLimits(g), invoiceTemplateCounts: invTplCounts(g) } } }; }
    if (a1 === 'settings' && m === 'POST') {
      const g = await getGlobal(); const upd = {};
      const str = (f, n) => { if (B[f] !== undefined) upd[f] = String(B[f]).trim().slice(0, n); };
      str('siteName', 60); str('supportWhatsapp', 20); str('supportTelegram', 60); str('supportEmail', 100); str('announcement', 300); str('announcementEn', 300);
      str('affiliateTerms', 4000); str('affiliateTermsBn', 4000); str('addFundTutorialUrl', 500);
      if (upd.addFundTutorialUrl && !/^https?:\/\//i.test(upd.addFundTutorialUrl)) fail(422,'Tutorial video URL must start with https://','টিউটোরিয়াল ভিডিও URL https:// দিয়ে শুরু হতে হবে');
      for (const f of ['referralCommissionL1','referralCommissionL2','referralCommissionL3','referralCommissionL4']) if (B[f] !== undefined) { const v=Number(B[f]); if(!isFinite(v)||v<0||v>100) fail(422,'Referral commission must be 0-100%','রেফারেল কমিশন ০-১০০% হতে হবে'); upd[f]=String(v); }
      str('contentHomeTitle', 200); str('contentHomeTitleBn', 200); str('contentHomeSub', 500); str('contentHomeSubBn', 500); str('contentFaq', 20000); str('contentPricingNote', 500); str('contentPricingNoteBn', 500);
      if (B.content && typeof B.content === 'object') { const cm = { homeTitle: 'contentHomeTitle', homeTitleBn: 'contentHomeTitleBn', homeSub: 'contentHomeSub', homeSubBn: 'contentHomeSubBn', faq: 'contentFaq', pricingNote: 'contentPricingNote', pricingNoteBn: 'contentPricingNoteBn' }; for (const k of Object.keys(cm)) if (B.content[k] !== undefined) upd[cm[k]] = String(B.content[k]).slice(0, k === 'faq' ? 20000 : 500); }
      if (B.referralDays !== undefined) upd.referralDays = String(Math.min(90, Math.max(0, Number(B.referralDays) || 0)));
      if (B.suspiciousAmount !== undefined) { const v = Number(B.suspiciousAmount); if (!isFinite(v) || v < 0) fail(422, 'Suspicious amount is not valid', 'সন্দেহজনক পরিমাণ সঠিক নয়'); upd.suspiciousAmount = String(Math.round(v)); }
      if (upd.supportEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(upd.supportEmail)) fail(422, 'Support email is not valid', 'সাপোর্ট ইমেইল সঠিক নয়');
      if (B.maintenance !== undefined) upd.maintenance = B.maintenance ? '1' : '';
      if (B.registrationOpen !== undefined) upd.registrationOpen = B.registrationOpen ? '1' : '0';
      if (B.trialDays !== undefined) upd.trialDays = String(Math.min(90, Math.max(0, Number(B.trialDays) || 0)));
      for (const [f, k] of [['priceStarter','starter'],['pricePro','pro'],['priceBusiness','business']]) if (B[f] !== undefined) { const v = Number(B[f]); if (!isFinite(v) || v < 0 || v > 100000) fail(422, 'Plan price is not valid', 'প্ল্যানের দাম সঠিক নয়'); upd[f] = String(Math.round(v)); }
      for (const f of ['invTplTrial','invTplStarter','invTplPro','invTplBusiness']) if (B[f] !== undefined && B[f] !== '') { const v = Number(B[f]); if (!isFinite(v) || v < 1 || v > 10) fail(422, 'Invoice templates per plan must be 1-10', 'প্রতি প্ল্যানে ইনভয়েস টেমপ্লেট ১-১০ হতে হবে'); upd[f] = String(Math.floor(v)); }
      for (const f of ['limitTrialStores','limitTrialDevices','limitTrialTx','limitStarterStores','limitStarterDevices','limitStarterTx','limitProStores','limitProDevices','limitProTx','limitBusinessStores','limitBusinessDevices','limitBusinessTx']) if (B[f] !== undefined) { const v = Number(B[f]); if (!isFinite(v) || v < 0 || v > 100000) fail(422, 'Plan limit is not valid (0-100000, 0 = unlimited)', 'প্ল্যান সীমা সঠিক নয় (০-১০০০০০, ০ = সীমাহীন)'); upd[f] = String(Math.floor(v)); }
      str('statsMerchants', 30); str('statsProcessed', 30);
      if (B.cryptoRate !== undefined) { const v=Number(B.cryptoRate); if(!isFinite(v)||v<1||v>1000) fail(422,'Dollar exchange rate must be 1-1000 BDT','ডলার রেট ১-১০০০ টাকা হতে হবে'); upd.cryptoRate=String(v); }
      if (B.usdRate !== undefined) { const v=Number(B.usdRate); if(!isFinite(v)||v<1||v>10000) fail(422,'USD rate must be 1-10000 BDT','USD রেট ১-১০০০০ টাকা হতে হবে'); upd.usdRate=String(v); }
      if (B.coinRates !== undefined) { const src=(B.coinRates&&typeof B.coinRates==='object')?B.coinRates:parseJ(B.coinRates,null); if(!src) fail(422,'Coin rates must be an object like {"BTC":12000000}','কয়েন রেট object হতে হবে, যেমন {"BTC":12000000}');
        const out={}; for(const c of COINS){ const v=Number(src[c[0]]); if(v>0){ if(v>1e12) fail(422,c[0]+' rate is too large',c[0]+' রেট খুব বেশি'); out[c[0]]=v; } } upd.coinRates=JSON.stringify(out); }
      if (B.tutorialVideos !== undefined) { let arr=B.tutorialVideos;
        if(typeof arr==='string'){ const t=arr.trim(); if(t.startsWith('[')) arr=parseJ(t,null); else arr=t.split(/\n+/).map(line=>{ const parts=line.split('|').map(x=>x.trim()); return parts.length>=2?{title:parts[0],titleBn:parts[0],url:parts[1],category:parts[2]||'general'}:{title:'Tutorial',titleBn:'টিউটোরিয়াল',url:parts[0]}; }).filter(x=>x.url); }
        if(!Array.isArray(arr)) fail(422,'Tutorial videos must be a list','টিউটোরিয়াল ভিডিও তালিকা হতে হবে');
        for(const x of arr){ if(!x||!/^https?:\/\//i.test(String(x.url||''))) fail(422,'Every tutorial video URL must start with https://','প্রতিটি টিউটোরিয়াল ভিডিও URL https:// দিয়ে শুরু হতে হবে'); }
        upd.tutorialVideos=JSON.stringify(tutorialList({tutorialVideos:JSON.stringify(arr)})); }
      if (B.delBanglaQr && g.banglaQr) { await R.del('media:' + g.banglaQr); upd.banglaQr = ''; }
      if (B.banglaQr) { const id = await saveImage(B.banglaQr); if (g.banglaQr) await R.del('media:' + g.banglaQr); upd.banglaQr = id; }
      for (const f of ['announcementStart','announcementEnd','maintenanceStart','maintenanceEnd']) if (B[f] !== undefined) { const v = B[f] === '' || B[f] === null ? '' : Number(B[f]); if (v !== '' && (!isFinite(v) || v < 0)) fail(422, 'Schedule time is not valid', 'শিডিউলের সময় সঠিক নয়'); upd[f] = v === '' ? '' : String(Math.floor(v)); }
      if (B.featureFlags !== undefined) { const src = (B.featureFlags && typeof B.featureFlags === 'object') ? B.featureFlags : parseJ(B.featureFlags, null); if (!src) fail(422, 'Feature flags must be an object', 'ফিচার ফ্ল্যাগ object হতে হবে'); const out = {}; for (const k of Object.keys(FLAG_DEF)) if (src[k] !== undefined) out[k] = !!src[k]; upd.featureFlags = JSON.stringify({ ...featureFlags(g), ...out }); }
      if (B.fraudRules !== undefined) { const src = (B.fraudRules && typeof B.fraudRules === 'object') ? B.fraudRules : parseJ(B.fraudRules, null); if (!src) fail(422, 'Fraud rules must be an object', 'ফ্রড রুল object হতে হবে'); upd.fraudRules = JSON.stringify(fraudRules({ fraudRules: JSON.stringify(src), suspiciousAmount: g.suspiciousAmount })); if (src.largeAmount !== undefined) upd.suspiciousAmount = String(Math.round(Number(src.largeAmount) || 0)); }
      for (const f of ['recvLimitPersonalDay','recvLimitPersonalMonth','recvLimitMerchantDay','recvLimitMerchantMonth','recvLimitAgentDay','recvLimitAgentMonth','recvLimitBanglaQRDay','recvLimitBanglaQRMonth']) if (B[f] !== undefined && B[f] !== '') { const v = Number(B[f]); if (!isFinite(v) || v < 0 || v > 100000000) fail(422, 'Receive limit is not valid (0 = unlimited)', 'রিসিভ লিমিট সঠিক নয় (০ = সীমাহীন)'); upd[f] = String(Math.floor(v)); }
      if (B.autoBackupDays !== undefined) upd.autoBackupDays = String(Math.min(90, Math.max(0, Math.floor(Number(B.autoBackupDays) || 0))));
      await R.hset('global:settings', upd); await audit('global-settings', Object.keys(upd).join(','));
      const g2 = await getGlobal(); return { body: { ok: true, global: { ...g2, banglaQr: g2.banglaQr ? '/api/media/' + g2.banglaQr : '', prices: planPrices(g2), planLimits: planLimits(g2), invoiceTemplateCounts: invTplCounts(g2) } } };
    }
    if (a1 === 'user-detail' && m === 'GET') {
      const us = await R.hgetall('user:' + String(q.id || '').replace(/\D/g, '')); if (!us) fail(404, 'User not found', 'ইউজার পাওয়া যায়নি');
      const refs = await R.zrevrange('user:' + us.id + ':payments', 0, 99); const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
      const devIds = await R.smembers('user:' + us.id + ':devices'); const devs = (await R.hgetallMany(devIds.map(i => 'device:' + i))).filter(Boolean);
      const ps = planState(us);
      return { body: { user: { id: us.id, name: us.name, email: us.email, phone: us.phone || '', businessName: us.businessName || '', verified: isVerified(us), suspended: us.suspended === '1', plan: ps.plan, planLabel: ps.label, planActive: ps.active, planExpires: ps.expires, planRequest: us.planRequest || '', created: Number(us.created || 0), apiCalls: Number(us.apiCalls || 0), apiLastUsed: Number(us.apiLastUsed || 0), wallets: parseJ(us.wallets, {}) },
        payments: pays.map(pubPay), devices: devs.map(d => ({ id: d.id, name: d.name, online: !!online(d), lastSeen: Number(d.lastSeen || 0) * 1000 })) } };
    }
    if (a1 === 'user-suspend' && m === 'POST') {
      const us = await R.hgetall('user:' + String(B.id || '').replace(/\D/g, '')); if (!us) fail(404, 'User not found', 'ইউজার পাওয়া যায়নি');
      const susp = B.suspend === false || B.suspend === '0' ? '' : '1';
      await R.hset('user:' + us.id, { suspended: susp, tokenVersion: String(Number(us.tokenVersion||1)+1) }); await audit(susp ? 'user-suspend' : 'user-activate', us.email);
      return { body: { ok: true, suspended: !!susp } };
    }
    if (a1 === 'user-trial' && m === 'POST') {
      const us = await R.hgetall('user:' + String(B.id || '').replace(/\D/g, '')); if (!us) fail(404, 'User not found', 'ইউজার পাওয়া যায়নি');
      const days = Math.min(366, Math.max(1, Number(B.days || 3) || 3));
      const base = Math.max(Date.now(), Number(us.trialEnds || 0));
      await R.hset('user:' + us.id, { trialEnds: base + days * 864e5 }); await audit('trial-extend', us.email + ' +' + days + 'd');
      await pushNotif(us.id, 'plan', 'Trial extended by ' + days + ' day(s)', 'ট্রায়াল ' + days + ' দিন বাড়ানো হয়েছে', '');
      return { body: { ok: true, trialEnds: base + days * 864e5 } };
    }
    if (a1 === 'user-apikey-reset' && m === 'POST') {
      const us = await R.hgetall('user:' + String(B.id || '').replace(/\D/g, '')); if (!us) fail(404, 'User not found', 'ইউজার পাওয়া যায়নি');
      const key = await issueApiKey(us.id); await audit('user-apikey-reset', us.email);
      return { body: { ok: true, apiKey: key, note: 'Shown once. Give it to the user securely; the old key no longer works.' } };
    }
    if (a1 === 'payments' && m === 'GET') {
      const userIds = await R.smembers('users:all'); const users = (await R.hgetallMany(userIds.map(i => 'user:' + i))).filter(Boolean);
      let all = [];
      for (const us of users) { const refs = await R.zrevrange('user:' + us.id + ':payments', 0, 499); (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean).forEach(x => all.push({ ...pubPay(x), uid: us.id, userEmail: us.email, userName: us.businessName || us.name })); }
      all.sort((a, b) => b.created - a.created);
      if (q.status) all = all.filter(x => x.status === q.status);
      if (q.method) all = all.filter(x => x.method === q.method);
      if (q.q) { const needle = String(q.q).toLowerCase(); all = all.filter(x => [x.ref, x.note, x.sender, x.trx, x.userEmail, x.userName].join(' ').toLowerCase().includes(needle)); }
      return { body: { payments: all.slice(0, 300), names } };
    }
    if (a1 === 'contact-status' && m === 'POST') {
      const c = await R.hgetall('contact:' + String(B.id || '').replace(/\D/g, '')); if (!c) fail(404, 'Message not found', 'বার্তা পাওয়া যায়নি');
      const st = B.status === 'replied' ? 'replied' : 'new'; await R.hset('contact:' + c.id, { status: st }); await audit('contact-' + st, c.email);
      return { body: { ok: true, status: st } };
    }
    if (a1 === 'audit' && m === 'GET') {
      let log = (await R.lrange('admin:audit', 0, 99)).map(x => parseJ(x, null)).filter(Boolean);
      if (q.q) { const needle = String(q.q).toLowerCase(); log = log.filter(x => (x.action + ' ' + (x.detail || '')).toLowerCase().includes(needle)); }
      return { body: { audit: log } };
    }
    if (a1 === 'export-csv' && m === 'GET') {
      const userIds = await R.smembers('users:all'); const users = (await R.hgetallMany(userIds.map(i => 'user:' + i))).filter(Boolean);
      if (q.type === 'payments') {
        const rows = [['Ref','UserEmail','Amount','Status','Method','Sender','TrxID','Note','Created','PaidAt']];
        for (const us of users) { const refs = await R.zrevrange('user:' + us.id + ':payments', 0, 999); (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean).forEach(x => rows.push([x.ref, us.email, x.amount, x.status, x.method, x.sender, x.trx, x.note, new Date(Number(x.created)).toISOString(), x.paidAt ? new Date(Number(x.paidAt)).toISOString() : ''])); }
        return { raw: Buffer.from(toCsv(rows)), type: 'text/csv; charset=utf-8', filename: 'admin-payments.csv' };
      }
      const rows = [['ID','Name','Business','Email','Phone','Verified','Suspended','Plan','PlanExpires','Created'], ...users.map(us => { const ps = planState(us); return [us.id, us.name, us.businessName || '', us.email, us.phone || '', isVerified(us) ? 'yes' : 'no', us.suspended === '1' ? 'yes' : 'no', ps.plan, ps.expires ? new Date(ps.expires).toISOString() : '', us.created ? new Date(Number(us.created)).toISOString() : '']; })];
      return { raw: Buffer.from(toCsv(rows)), type: 'text/csv; charset=utf-8', filename: 'admin-users.csv' };
    }
    if (a1 === 'auto' && m === 'GET') {
      const dev = (await R.hgetallMany((await R.smembers('devices:all')).map(i => 'device:' + i))).filter(Boolean);
      for (const d of dev) { const us = await R.hgetall('user:' + d.uid); d.uname = us ? us.name : ''; d.uemail = us ? us.email : ''; }
      const rec = (await R.hgetallMany((await R.lrange('received:all', 0, 19)).map(i => 'received:' + i))).filter(Boolean);
      return { body: { devices: dev.map(d => ({ id: d.id, name: d.name, user: d.uname, email: d.uemail, online: !!online(d) })), received: rec.map(r => ({ id: r.id, amount: Number(r.amount), sender: r.sender, trx: r.trx, matched: r.matched })) } };
    }
    if (a1 === 'test' && m === 'POST') return { body: parseSms(B.sms) };
    if (a1 === 'methods' && m === 'GET') { const g = await getGlobal(); return { body: { methods: ms.map(pubMethod).map(x => ({ ...x, qrId: (ms.find(y => y.key === x.key) || {}).qr })), types: METHOD_TYPES, globalBanglaQr: g.banglaQr ? '/api/media/' + g.banglaQr : '' } }; }
    if (a1 === 'method-save' && m === 'POST') {
      const cur = ms.find(x => x.key === B.key); if (!cur) fail(404, 'Not found', 'পাওয়া যায়নি'); const upd = {};
      for (const [f, n] of [['name', 60], ['number', 120], ['steps', 3000], ['stepsEn', 3000], ['network', 80], ['asset', 30], ['note', 200]]) if (B[f] !== undefined) upd[f] = String(B[f]).trim().slice(0, n);
      if (B.mtype !== undefined) upd.mtype = normalizeType(B.mtype);
      if (B.mlabel !== undefined) upd.mlabel = String(B.mlabel).trim().slice(0, 60);
      if (B.stepsCustom !== undefined) upd.stepsCustom = B.stepsCustom ? '1' : '';
      if (B.regenSteps) { const tp = upd.mtype || normalizeType(cur.mtype); upd.steps = defSteps(cur.key, 'bn', tp); upd.stepsEn = defSteps(cur.key, 'en', tp); upd.stepsCustom = ''; }
      if ((upd.mtype || normalizeType(cur.mtype)) === 'Bangla QR') upd.number = upd.number !== undefined ? upd.number : (cur.number || '');
      if (B.enabled !== undefined) upd.enabled = B.enabled ? '1' : '0';
      if (B.feePercent !== undefined) upd.feePercent = String(Math.min(50,Math.max(0,Number(B.feePercent)||0)));
      if (B.feeFlat !== undefined) upd.feeFlat = String(Math.min(100000,Math.max(0,Number(B.feeFlat)||0)));
      if (B.feeType !== undefined) upd.feeType = B.feeType==='flat'?'flat':'percent';
      if (B.feeBearer !== undefined) upd.feeBearer = B.feeBearer==='merchant'?'merchant':'customer';
      if (B.verifyMode !== undefined) upd.verifyMode = normVerifyMode(B.verifyMode,'trx');
      if (B.design !== undefined) upd.design = DESIGN_RE.test(B.design||'')?B.design:'';
      if (B.delQr && cur.qr) { await R.del('media:' + cur.qr); upd.qr = ''; }
      if (B.qr) { const id = await saveImage(B.qr); if (cur.qr) await R.del('media:' + cur.qr); upd.qr = id; }
      if (B.logo) { const id = await saveImage(B.logo); upd.logo = '/api/media/' + id; }
      await R.hset('method:' + cur.key, upd); await audit('method-save', cur.key + ' ' + (upd.mtype || '')); return { body: { ok: true } };
    }
    if (a1 === 'method-add' && m === 'POST') {
      const name = String(B.name || '').trim(); const key = String(B.key || name).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30);
      if (!name || !key || ms.find(x => x.key === key)) fail(409, 'Enter a name; the key must not already exist', 'নাম দিন; কী আগে থেকে থাকা চলবে না');
      const logo = B.logo ? '/api/media/' + await saveImage(B.logo) : '';
      const tp = normalizeType(B.mtype); await R.hset('method:' + key, { key, name, color: '#4f46e5', number: '', mtype: tp, mlabel: '', stepsCustom: '', steps: defSteps(key, 'bn', tp), stepsEn: defSteps(key, 'en', tp), qr: '', logo, enabled: 0, sort: ms.length + 1 });
      await R.sadd('methods', key); return { body: { ok: true } };
    }
    if (a1 === 'method-delete' && m === 'POST') {
      const cur = ms.find(x => x.key === B.key); if (cur) { if (cur.qr) await R.del('media:' + cur.qr); await R.del('method:' + cur.key); await R.srem('methods', cur.key); } return { body: { ok: true } };
    }
    if (a1 === 'coupons' && m === 'GET' && !seg[2]) {
      const list = (await R.hgetallMany((await R.smembers('admincoupons')).map(c => 'admincoupon:' + c))).filter(x => x && x.deleted !== '1').map(pubCoupon);
      return { body: { coupons: list } };
    }
    if (a1 === 'coupons' && m === 'POST' && !seg[2]) {
      const code = String(B.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (code.length < 3 || code.length > 30) fail(422, 'Coupon code must be 3-30 characters', 'কুপন কোড ৩-৩০ অক্ষরের হতে হবে');
      const type = B.type === 'discount' ? 'discount' : 'trial';
      const value = Number(B.value);
      if (!isFinite(value) || value <= 0 || (type === 'discount' && value > 100) || (type === 'trial' && value > 366)) fail(422, 'Coupon value is not valid (trial days or discount %)', 'কুপনের মান সঠিক নয় (ট্রায়াল দিন অথবা ছাড় %)');
      const cur = await R.hgetall('admincoupon:' + code);
      const c = { code, type, value, minAmount: 0, maxUses: Math.max(0, Math.floor(Number(B.maxUses) || 0)), used: cur ? Number(cur.used || 0) : 0, expires: Number(B.expiresDays) > 0 ? Date.now() + Number(B.expiresDays) * 864e5 : 0, created: (cur && cur.created) || Date.now(), deleted: '' };
      await R.hset('admincoupon:' + code, c); await R.sadd('admincoupons', code);
      await audit('admin-coupon-save', code + ' ' + type + ' ' + value);
      return { body: { coupon: pubCoupon(c) } };
    }
    if (a1 === 'coupons' && seg[2] === 'delete' && m === 'POST') {
      const code = String(B.code || '').trim().toUpperCase();
      const c = await R.hgetall('admincoupon:' + code);
      if (!c) fail(404, 'Coupon not found', 'কুপন পাওয়া যায়নি');
      await R.hset('admincoupon:' + code, { deleted: '1' }); await R.srem('admincoupons', code);
      await audit('admin-coupon-delete', code);
      return { body: { ok: true } };
    }
    if (a1 === 'refunds' && m === 'GET' && !seg[2]) {
      const ids = await R.zrevrange('refunds:all', 0, 299);
      const list = (await R.hgetallMany(ids.map(i => 'refund:' + i))).filter(Boolean);
      const out = [];
      for (const r of list) { const us = await R.hgetall('user:' + r.uid) || {}; out.push({ id: r.id, ref: r.ref, uid: r.uid, userEmail: us.email || '', userName: us.businessName || us.name || '', amount: Number(r.amount), reason: r.reason || '', status: r.status, note: r.note || '', created: Number(r.created) }); }
      return { body: { refunds: out } };
    }
    if (a1 === 'refunds' && seg[2] === 'act' && m === 'POST') {
      const r = await R.hgetall('refund:' + String(B.id || '').replace(/\D/g, ''));
      if (!r) fail(404, 'Refund request not found', 'রিফান্ড অনুরোধ পাওয়া যায়নি');
      if (r.status !== 'pending') fail(409, 'This refund was already decided', 'এই রিফান্ডের সিদ্ধান্ত আগেই হয়েছে');
      const approve = B.act === 'approve';
      const note = String(B.note || '').slice(0, 300);
      await R.hset('refund:' + r.id, { status: approve ? 'approved' : 'rejected', note, decidedAt: Date.now() });
      if (approve) await R.hset('payment:' + r.ref, { refunded: '1', refundNote: ('Refunded ৳' + Number(r.amount) + (note ? ' · ' + note : '')).slice(0, 300), adminNote: ('Refunded ৳' + Number(r.amount) + (note ? ' · ' + note : '')).slice(0, 300) });
      await audit('refund-' + (approve ? 'approve' : 'reject'), r.ref + ' ৳' + Number(r.amount));
      await pushNotif(r.uid, 'refund', approve ? 'Refund approved' : 'Refund rejected', approve ? 'রিফান্ড অনুমোদিত' : 'রিফান্ড প্রত্যাখ্যাত', r.ref + ' · ৳' + Number(r.amount) + (note ? ' · ' + note : ''));
      return { body: { ok: true, status: approve ? 'approved' : 'rejected' } };
    }
    if (a1 === 'suspicious' && m === 'GET') {
      const list = (await R.lrange('admin:suspicious', 0, 99)).map(x => parseJ(x, null)).filter(Boolean);
      return { body: { suspicious: list } };
    }
    if (a1 === 'activity' && m === 'GET') {
      const list = (await R.lrange('admin:activity', 0, 99)).map(x => parseJ(x, null)).filter(Boolean);
      return { body: { activity: list } };
    }
    if (a1 === 'expiring' && m === 'GET') {
      const days = Math.min(90, Math.max(1, Number(q.days) || 7));
      const users = (await R.hgetallMany((await R.smembers('users:all')).map(i => 'user:' + i))).filter(Boolean);
      const list = users.map(us => { const ps = planState(us); return { id: us.id, name: us.name, email: us.email, phone: us.phone || '', businessName: us.businessName || '', plan: ps.plan, planLabel: ps.label, planActive: ps.active, expires: ps.expires, daysLeft: Math.ceil((ps.expires - Date.now()) / 864e5) }; })
        .filter(x => x.planActive && x.expires > Date.now() && x.expires <= Date.now() + days * 864e5)
        .sort((a, b) => a.expires - b.expires);
      return { body: { users: list, days } };
    }
    if (a1 === 'tickets' && m === 'GET') {
      const ids = await R.zrevrange('tickets:all', 0, 499);
      let list = (await R.hgetallMany(ids.map(i => 'ticket:' + i))).filter(Boolean).map(pubTicket);
      if (q.status) list = list.filter(x => x.status === q.status);
      return { body: { tickets: list, open: list.filter(x => x.status === 'open').length } };
    }
    if (a1 === 'tickets' && m === 'POST') {
      const tk = await R.hgetall('ticket:' + String(B.id || '').replace(/[^A-Za-z0-9]/g, ''));
      if (!tk) fail(404, 'Ticket not found', 'টিকিট পাওয়া যায়নি');
      const msgs = parseJ(tk.messages, []);
      const message = String(B.message || B.reply || '').trim().slice(0, 3000);
      if (message) msgs.push({ from: 'admin', name: adminAuth.name || adminAuth.email || 'Support', text: message, at: Date.now() });
      let status = ['open','replied','closed'].includes(String(B.status||'').toLowerCase()) ? String(B.status).toLowerCase() : (message ? 'replied' : tk.status);
      await R.hset('ticket:' + tk.id, { messages: JSON.stringify(msgs.slice(-100)), status, updated: Date.now() });
      await audit('ticket-' + status, tk.id);
      await pushNotif(tk.uid, 'ticket', 'Support ticket ' + status + ': ' + tk.subject, 'সাপোর্ট টিকিট ' + status + ': ' + tk.subject, message.slice(0, 200));
      return { body: { ok: true, ticket: pubTicket({ ...tk, messages: JSON.stringify(msgs), status, updated: Date.now() }) } };
    }
    if (a1 === 'referrals' && m === 'GET') {
      const users = (await R.hgetallMany((await R.smembers('users:all')).map(i => 'user:' + i))).filter(Boolean);
      const list = users.filter(us => Number(us.referralCount || 0) > 0)
        .map(us => ({ id: us.id, name: us.name, email: us.email, refCode: us.refCode || '', referrals: Number(us.referralCount || 0), daysEarned: Number(us.referralDaysEarned || 0), earnings: Number(us.referralEarnings||0), referredBy: us.referredBy||'' }))
        .sort((a, b) => b.referrals - a.referrals);
      return { body: { referrals: list, commissionRates: referralRates(await getGlobal()) } };
    }
    if (a1 === 'admins' && m === 'GET' && !seg[2]) {
      const emails = await R.smembers('adminaccts');
      const list = (await R.hgetallMany(emails.map(e => 'adminacct:' + e))).filter(Boolean).map(x => ({ email: x.email, role: x.role || 'support', name: x.name || '', created: Number(x.created || 0) }));
      return { body: { admins: list } };
    }
    if (a1 === 'admins' && m === 'POST' && !seg[2]) {
      const email = String(B.email || '').trim().toLowerCase();
      const pass = String(B.pass || B.password || '');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(422, 'Enter a valid admin email', 'সঠিক অ্যাডমিন ইমেইল দিন');
      const cur = await R.hgetall('adminacct:' + email);
      if (!cur && pass.length < 8) fail(422, 'Admin password must be at least 8 characters', 'অ্যাডমিন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
      const role = B.role === 'super' ? 'super' : 'support';
      const upd = { email, role, name: String(B.name || (cur && cur.name) || '').trim().slice(0, 100), created: (cur && cur.created) || Date.now() };
      if (pass) { if (pass.length < 8) fail(422, 'Admin password must be at least 8 characters', 'অ্যাডমিন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে'); upd.pass = hashPass(pass); }
      await R.hset('adminacct:' + email, upd); await R.sadd('adminaccts', email);
      await audit('admin-account-save', email + ' ' + role);
      return { body: { ok: true, admin: { email, role, name: upd.name } } };
    }
    if (a1 === 'admins' && seg[2] === 'delete' && m === 'POST') {
      const email = String(B.email || '').trim().toLowerCase();
      const cur = await R.hgetall('adminacct:' + email);
      if (!cur) fail(404, 'Admin account not found', 'অ্যাডমিন অ্যাকাউন্ট পাওয়া যায়নি');
      await R.del('adminacct:' + email); await R.srem('adminaccts', email);
      await audit('admin-account-delete', email);
      return { body: { ok: true } };
    }

    if (a1 === 'wallet-adjust' && m === 'POST') {
      let uid=String(B.uid||B.userId||'').replace(/\D/g,'');
      if(!uid&&B.email) uid=await R.get('email:'+String(B.email).trim().toLowerCase());
      const us=uid?await R.hgetall('user:'+uid):null; if(!us) fail(404,'User not found','ইউজার পাওয়া যায়নি');
      const amount=money(Number(B.amount)); if(!isFinite(amount)||amount===0||Math.abs(amount)>500000) fail(422,'Enter a valid adjustment amount','সঠিক পরিমাণ দিন');
      const e=await walletLedger(uid,'admin-adjust',amount,String(B.note||'Admin adjustment'),'');
      await audit('wallet-adjust',us.email+' '+amount); await pushNotif(uid,'wallet','Wallet balance updated','ওয়ালেট ব্যালেন্স হালনাগাদ হয়েছে','৳'+e.balanceAfter);
      return { body:{ ok:true,email:us.email,balance:e.balanceAfter,entry:e } };
    }
    if (a1 === 'topups' && m === 'GET' && !seg[2]) {
      const ids=await R.zrevrange('topups:all',0,199);
      const list=[]; for(const t of (await R.hgetallMany(ids.map(i=>'topup:'+i))).filter(Boolean)){ const us=await R.hgetall('user:'+t.uid)||{};
        list.push({id:t.id,uid:t.uid,email:us.email||'',name:us.businessName||us.name||'',amount:Number(t.amount),status:t.status,ref:t.ref||'',created:Number(t.created||0)}); }
      return { body:{ topups:list } };
    }
    if (a1 === 'topups' && seg[2] === 'act' && m === 'POST') {
      const t=await R.hgetall('topup:'+String(B.id||'').replace(/\D/g,'')); if(!t) fail(404,'Top-up not found','টপ-আপ পাওয়া যায়নি');
      if(B.act==='reject'){ if(t.credited==='1') fail(409,'Already credited','আগেই ব্যালেন্স যোগ হয়েছে');
        await R.hset('topup:'+t.id,{status:'rejected'}); await audit('topup-reject',t.id); return { body:{ ok:true,status:'rejected' } }; }
      const done=await creditTopup(t.id,'admin'); await audit('topup-approve',t.id+' ৳'+t.amount);
      const us=await R.hgetall('user:'+t.uid)||{}; return { body:{ ok:true,status:'approved',credited:done,balance:money(Number(us.balance||0)) } };
    }
    if (a1 === 'withdrawals' && m === 'GET') {
      const ids=await R.zrevrange('withdrawals:all',0,199); const list=[];
      for(const w of (await R.hgetallMany(ids.map(i=>'withdraw:'+i))).filter(Boolean)){ const us=await R.hgetall('user:'+w.uid)||{};
        list.push({...pubWithdraw(w),email:us.email||'',name:us.businessName||us.name||''}); }
      return { body:{ withdrawals:list } };
    }
    if (a1 === 'withdrawals' && seg[2]==='act' && m === 'POST') {
      const w=await R.hgetall('withdraw:'+String(B.id||'').replace(/\D/g,'')); if(!w) fail(404,'Withdrawal not found','উইথড্র পাওয়া যায়নি');
      if(w.status!=='pending') fail(409,'Withdrawal already decided','উইথড্রর সিদ্ধান্ত আগেই হয়েছে');
      const approve=B.act==='approve'; const note=String(B.note||'').slice(0,300);
      await R.hset('withdraw:'+w.id,{status:approve?'approved':'rejected',note,updated:Date.now()});
      if(!approve) await walletLedger(w.uid,'affiliate-withdraw-refund',Number(w.amount),'Affiliate withdraw rejected — refunded',w.id);
      await audit('withdraw-'+(approve?'approve':'reject'),w.id+' ৳'+w.amount);
      await pushNotif(w.uid,'wallet',approve?'Withdrawal approved':'Withdrawal rejected',approve?'উইথড্র অনুমোদিত হয়েছে':'উইথড্র বাতিল হয়েছে','৳'+Number(w.amount)+' · '+w.method+(note?' · '+note:''));
      return { body:{ ok:true,status:approve?'approved':'rejected',withdrawal:pubWithdraw({...w,status:approve?'approved':'rejected',note}) } };
    }
    if (a1 === 'backup-restore' && m === 'POST') {
      if (!(B.confirm === true || B.confirm === 'true' || B.confirm === '1')) fail(422, 'Send confirm: true to restore the backup', 'ব্যাকআপ পুনরুদ্ধারে confirm: true পাঠান');
      const data = (B.data && typeof B.data === 'object') ? B.data : null;
      if (!data) fail(422, 'Backup data is missing', 'ব্যাকআপ ডাটা পাওয়া যায়নি');
      const counts = { users: 0, payments: 0, methods: 0, invoices: 0, adminCoupons: 0, global: 0 };
      const skip = new Set(['pass', 'apiKey', 'apiKeyHash', 'verifyHash', 'resetHash', 'webhookSecret']);
      for (const u0 of (Array.isArray(data.users) ? data.users : [])) {
        if (!u0 || !u0.id || !u0.email) continue;
        const existing = await R.hgetall('user:' + u0.id);
        const upd = {};
        for (const [k, v] of Object.entries(u0)) { if (skip.has(k) || v === null || typeof v === 'object') continue; upd[k] = v; }
        if (!existing && !upd.pass) upd.pass = '';
        if (existing) for (const k of skip) delete upd[k];
        await R.hset('user:' + u0.id, upd);
        await R.set('email:' + String(u0.email).toLowerCase(), String(u0.id));
        await R.sadd('users:all', u0.id);
        if (upd.refCode) await R.set('refcode:' + upd.refCode, String(u0.id));
        counts.users++;
      }
      for (const p0 of (Array.isArray(data.payments) ? data.payments : [])) {
        if (!p0 || !p0.ref) continue;
        const upd = {}; for (const [k, v] of Object.entries(p0)) { if (v === null || typeof v === 'object') continue; upd[k] = v; }
        await R.hset('payment:' + p0.ref, upd);
        if (p0.uid) await R.zadd('user:' + p0.uid + ':payments', Number(p0.created) || Date.now(), p0.ref);
        counts.payments++;
      }
      for (const m0 of (Array.isArray(data.methods) ? data.methods : [])) {
        if (!m0 || !m0.key) continue;
        const upd = {}; for (const [k, v] of Object.entries(m0)) { if (v === null || typeof v === 'object') continue; upd[k] = v; }
        await R.hset('method:' + m0.key, upd); await R.sadd('methods', m0.key);
        counts.methods++;
      }
      for (const inv of (Array.isArray(data.invoices) ? data.invoices : [])) {
        if (!inv || !inv.ref) continue;
        const upd = {}; for (const [k, v] of Object.entries(inv)) { if (v === null || typeof v === 'object') continue; upd[k] = v; }
        await R.hset('invoice:' + inv.ref, upd);
        if (inv.uid) await R.zadd('user:' + inv.uid + ':invoices', Number(inv.created) || Date.now(), inv.ref);
        counts.invoices++;
      }
      for (const c of (Array.isArray(data.adminCoupons || data.coupons) ? (data.adminCoupons || data.coupons) : [])) {
        if (!c || !c.code) continue;
        const upd = {}; for (const [k, v] of Object.entries(c)) { if (v === null || typeof v === 'object') continue; upd[k] = v; }
        await R.hset('admincoupon:' + String(c.code).toUpperCase(), upd); await R.sadd('admincoupons', String(c.code).toUpperCase());
        counts.adminCoupons++;
      }
      if (data.global && typeof data.global === 'object') {
        const upd = {};
        for (const [k, v] of Object.entries(data.global)) { if (v === null || typeof v === 'object' || k === 'prices') continue; upd[k] = k === 'banglaQr' ? String(v).replace(/^\/api\/media\//, '') : v; }
        if (Object.keys(upd).length) { await R.hset('global:settings', upd); counts.global = 1; }
      }
      await audit('backup-restore', JSON.stringify(counts));
      await pushActivity('backup-restore', JSON.stringify(counts), '');
      return { body: { ok: true, restored: counts } };
    }

    if (a1 === 'live' && m === 'GET') {
      const userIds = await R.smembers('users:all'); const users = (await R.hgetallMany(userIds.map(i => 'user:' + i))).filter(Boolean);
      const all = []; for (const us of users) { const refs = await R.zrevrange('user:' + us.id + ':payments', 0, 199); (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean).forEach(x => all.push({ ...x, userEmail: us.email, userName: us.businessName || us.name })); }
      all.sort((a, b) => b.created - a.created);
      const now = Date.now(), h1 = now - 3600e3, today0 = new Date(); today0.setHours(0,0,0,0);
      const devs = (await R.hgetallMany((await R.smembers('devices:all')).map(i => 'device:' + i))).filter(Boolean);
      const byStatus = {}, byMethod = {};
      for (const x of all) { byStatus[x.status] = (byStatus[x.status] || 0) + 1; if (x.status === 'paid' && x.method) byMethod[x.method] = (byMethod[x.method] || 0) + Number(x.amount || 0); }
      const top = {}; for (const x of all) if (x.status === 'paid') top[x.userEmail] = (top[x.userEmail] || 0) + Number(x.amount || 0);
      const activity = (await R.lrange('admin:activity', 0, 29)).map(x => parseJ(x, null)).filter(Boolean);
      return { body: { at: now, users: users.length, onlineDevices: devs.filter(d => online(d)).length, devices: devs.length,
        pending: all.filter(x => ['created','verifying'].includes(x.status)).length,
        lastHour: { payments: all.filter(x => x.created >= h1).length, paid: all.filter(x => x.status === 'paid' && (x.paidAt || x.created) >= h1).length, amount: all.filter(x => x.status === 'paid' && (x.paidAt || x.created) >= h1).reduce((a, x) => a + Number(x.amount || 0), 0) },
        today: { payments: all.filter(x => x.created >= today0.getTime()).length, paidAmount: all.filter(x => x.status === 'paid' && (x.paidAt || x.created) >= today0.getTime()).reduce((a, x) => a + Number(x.amount || 0), 0) },
        byStatus, byMethod, names, topMerchants: Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([email, amount]) => ({ email, amount })),
        recent: all.slice(0, 15).map(x => ({ ...pubPay(x), userEmail: x.userEmail, userName: x.userName })), activity } };
    }
    if (a1 === 'impersonate' && m === 'POST') {
      if (adminAuth.role !== 'super') fail(403, 'Super admin only', 'শুধু সুপার অ্যাডমিন');
      const us = await R.hgetall('user:' + String(B.id || '').replace(/\D/g, '')); if (!us) fail(404, 'User not found', 'ইউজার পাওয়া যায়নি');
      await audit('impersonate-view', us.email); await pushActivity('impersonate-view', us.email, us.id);
      return { body: { ok: true, token: sign({ u: String(us.id), role: 'view', impersonate: 1 }, 3600), email: us.email, name: us.businessName || us.name, viewOnly: true, expiresInMinutes: 60 } };
    }
    if (a1 === 'bulk' && m === 'POST') {
      if (adminAuth.role !== 'super') fail(403, 'Super admin only', 'শুধু সুপার অ্যাডমিন');
      const ids = (Array.isArray(B.ids) ? B.ids : []).map(x => String(x).replace(/\D/g, '')).filter(Boolean).slice(0, 200);
      if (!ids.length) fail(422, 'Select at least one user', 'কমপক্ষে একজন ইউজার বাছুন');
      const action = String(B.action || ''); let done = 0; const failed = [];
      for (const id of ids) {
        const us = await R.hgetall('user:' + id); if (!us) { failed.push(id); continue; }
        try {
          if (action === 'suspend') { const bu=await R.hgetall('user:'+id)||{}; await R.hset('user:' + id, { suspended: '1', tokenVersion: String(Number(bu.tokenVersion||1)+1) }); }
          else if (action === 'activate') await R.hset('user:' + id, { suspended: '' });
          else if (action === 'trial') { const days = Math.min(366, Math.max(1, Number(B.days || 3) || 3)); await R.hset('user:' + id, { trialEnds: Math.max(Date.now(), Number(us.trialEnds || 0)) + days * 864e5 }); await pushNotif(id, 'plan', 'Trial extended by ' + days + ' day(s)', 'ট্রায়াল ' + days + ' দিন বাড়ানো হয়েছে', ''); }
          else if (action === 'plan') { const plan = String(B.plan || ''); if (!['starter','pro','business'].includes(plan)) fail(422, 'Choose a plan', 'প্ল্যান বাছুন'); const days = Math.min(366, Math.max(1, Number(B.days || 30) || 30)); await R.hset('user:' + id, { plan, planExpires: Date.now() + days * 864e5, planRequest: '' }); await pushNotif(id, 'plan', 'Plan activated: ' + plan, 'প্ল্যান চালু হয়েছে: ' + plan, days + ' days'); }
          else if (action === 'notify') await pushNotif(id, 'system', String(B.title || 'Notice').slice(0, 120), String(B.titleBn || B.title || 'নোটিশ').slice(0, 120), String(B.message || '').slice(0, 500));
          else fail(422, 'Unknown bulk action', 'অজানা bulk action');
          done++;
        } catch (e) { failed.push(id); }
      }
      await audit('bulk-' + action, done + '/' + ids.length);
      return { body: { ok: true, action, done, failed } };
    }
    if (a1 === 'flags' && m === 'GET') { const g = await getGlobal(); return { body: { flags: featureFlags(g), defaults: FLAG_DEF } }; }
    if (a1 === 'flags' && m === 'POST') {
      if (adminAuth.role !== 'super') fail(403, 'Super admin only', 'শুধু সুপার অ্যাডমিন');
      const g = await getGlobal(); const src = (B.flags && typeof B.flags === 'object') ? B.flags : B; const out = { ...featureFlags(g) };
      for (const k of Object.keys(FLAG_DEF)) if (src[k] !== undefined) out[k] = !!src[k];
      await R.hset('global:settings', { featureFlags: JSON.stringify(out) }); await audit('feature-flags', JSON.stringify(out));
      return { body: { ok: true, flags: out } };
    }
    if (a1 === 'fraud' && m === 'GET') { const g = await getGlobal(); const list = (await R.lrange('admin:suspicious', 0, 49)).map(x => parseJ(x, null)).filter(Boolean); return { body: { rules: fraudRules(g), suspicious: list } }; }
    if (a1 === 'fraud' && m === 'POST') {
      if (adminAuth.role !== 'super') fail(403, 'Super admin only', 'শুধু সুপার অ্যাডমিন');
      const g = await getGlobal(); const rules = fraudRules({ fraudRules: JSON.stringify(B.rules || B), suspiciousAmount: g.suspiciousAmount });
      await R.hset('global:settings', { fraudRules: JSON.stringify(rules), suspiciousAmount: String(Math.round(rules.largeAmount)) });
      await audit('fraud-rules', JSON.stringify(rules)); return { body: { ok: true, rules } };
    }
    if (a1 === 'health-check' && m === 'GET') {
      const g = await getGlobal(); const t0 = Date.now(); let dbOk = false, dbMs = null, dbErr = '';
      try { await R.hgetall('global:settings'); dbOk = true; dbMs = Date.now() - t0; } catch (e) { dbErr = String((e && e.message) || e).slice(0, 200); }
      const counts = { users: (await R.smembers('users:all')).length, devices: (await R.smembers('devices:all')).length, pending: (await R.smembers('pending')).length, methods: ms.length };
      return { body: { ok: dbOk, version: VERSION, at: Date.now(), uptimeSec: Math.floor(process.uptime()), node: process.version, database: { configured: R.configured() || ENV.LOCAL_TEST === '1', ok: dbOk, ms: dbMs, error: dbErr, hint: dbOk ? '' : 'Check UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL + KV_REST_API_TOKEN) in Vercel Environment Variables, then redeploy.' },
        env: { adminPasswordSet: !!ENV.ADMIN_PASSWORD, sessionSecretSet: !!ENV.SESSION_SECRET, emailProviderSet: emailProviderSet(), totpSet: !!ENV.ADMIN_TOTP_SECRET },
        site: siteName(g), maintenance: maintenanceLive(g), flags: featureFlags(g), counts, autoBackupDays: Number(g.autoBackupDays || 0), lastAutoBackup: Number(g.lastAutoBackup || 0) || null } };
    }
    if (a1 === 'backups' && m === 'GET') {
      const list = (await R.lrange('admin:backups', 0, 19)).map(x => parseJ(x, null)).filter(Boolean).map(b => ({ id: b.id, at: b.at, counts: b.counts, auto: !!b.auto }));
      const g = await getGlobal(); return { body: { backups: list, autoBackupDays: Number(g.autoBackupDays || 0), lastAutoBackup: Number(g.lastAutoBackup || 0) || null } };
    }
    if (a1 === 'backup-auto' && m === 'POST') {
      if (adminAuth.role !== 'super') fail(403, 'Super admin only', 'শুধু সুপার অ্যাডমিন');
      const g = await getGlobal();
      if (B.days !== undefined) await R.hset('global:settings', { autoBackupDays: String(Math.min(90, Math.max(0, Math.floor(Number(B.days) || 0)))) });
      const due = B.force || !(Number(g.autoBackupDays) > 0) || (Date.now() - Number(g.lastAutoBackup || 0) >= Number(g.autoBackupDays) * 864e5);
      if (!due) return { body: { ok: true, skipped: true, lastAutoBackup: Number(g.lastAutoBackup || 0) || null } };
      const users = (await R.hgetallMany((await R.smembers('users:all')).map(i => 'user:' + i))).filter(Boolean).map(({ pass, apiKey, apiKeyHash, verifyHash, resetHash, webhookSecret, telegramBotToken, ...x }) => x);
      const payments = []; for (const us of users) { const refs = await R.zrange('user:' + us.id + ':payments', 0, -1); payments.push(...(await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean)); }
      const snap = { id: rand(4), at: Date.now(), auto: !B.force, counts: { users: users.length, payments: payments.length, methods: ms.length }, data: { exportedAt: new Date().toISOString(), users, payments, methods: ms, global: g } };
      await R.lpush('admin:backups', JSON.stringify(snap)); await R.ltrim('admin:backups', 0, 9);
      await R.hset('global:settings', { lastAutoBackup: String(Date.now()) });
      await audit('backup-auto', JSON.stringify(snap.counts));
      return { body: { ok: true, id: snap.id, at: snap.at, counts: snap.counts } };
    }
    if (a1 === 'export' && m === 'GET') { if (adminAuth.role === 'support') fail(403, 'Full export needs a super admin.', 'সম্পূর্ণ এক্সপোর্টে সুপার অ্যাডমিন লাগবে।');   // ব্যাকআপ: সব ডাটা JSON আকারে
      const users = (await R.hgetallMany((await R.smembers('users:all')).map(i => 'user:' + i))).filter(Boolean).map(({ pass, apiKey, apiKeyHash, verifyHash, resetHash, webhookSecret, ...x }) => x);
      const payments = []; for (const us of users) { const refs = await R.zrange('user:' + us.id + ':payments', 0, -1); payments.push(...(await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean)); }
      const devices = (await R.hgetallMany((await R.smembers('devices:all')).map(i => 'device:' + i))).filter(Boolean).map(({ apiKey, apiKeyHash, ...x }) => x);
      const g = await getGlobal();
      const adminCoupons = (await R.hgetallMany((await R.smembers('admincoupons')).map(c => 'admincoupon:' + c))).filter(x => x && x.deleted !== '1');
      const invoices = []; for (const us of users) { const refs = await R.zrange('user:' + us.id + ':invoices', 0, -1); invoices.push(...(await R.hgetallMany(refs.map(r => 'invoice:' + r))).filter(Boolean)); }
      return { body: { exportedAt: new Date().toISOString(), users, payments, devices, methods: ms, global: g, adminCoupons, coupons: adminCoupons, invoices } };
    }
  }
  const e = new HttpError(404, 'API route not found: ' + m + ' /api/' + seg.join('/') + '. Check the address, or redeploy the latest package.', 'API রুট পাওয়া যায়নি: ' + m + ' /api/' + seg.join('/') + '। ঠিকানা দেখুন, অথবা সর্বশেষ প্যাকেজ আবার deploy করুন।');
  e.code = 'ROUTE_NOT_FOUND'; throw e;
}

module.exports = async function handler(req, res) {
  // ALLOWED_ORIGIN normalize: trailing slash / comma-list সহ্য করা হয় (ব্রাউজার Origin-এ slash থাকে না)
  const reqOrigin = String(req.headers.origin || '').trim().replace(/\/+$/, '');
  const allowed = String(ENV.ALLOWED_ORIGIN || '').split(',').map(x => x.trim().replace(/\/+$/, '')).filter(Boolean);
  let allowOrigin = '*';
  if (allowed.length && !allowed.includes('*')) allowOrigin = allowed.includes(reqOrigin) ? reqOrigin : allowed[0];
  else if (reqOrigin) allowOrigin = reqOrigin;
  res.setHeader('Access-Control-Allow-Origin', allowOrigin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key, X-Device-Key, Idempotency-Key');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  try {
    const r = await route(req);
    if (r.raw) { res.statusCode = 200; res.setHeader('Content-Type', r.type); if (r.filename) res.setHeader('Content-Disposition', 'attachment; filename="' + r.filename + '"'); res.setHeader('Cache-Control', r.filename ? 'no-store' : 'public, max-age=86400'); return res.end(r.raw); }
    res.statusCode = r.code || 200; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(r.body));
  } catch (e) {
    const code = e.http || 500; if (!e.http) { console.error(e); if (typeof F4 !== 'undefined' && F4) F4.logError('server', e.message, String(req.url||'').replace(/(cron%2Fprocess%2F|cron\/process\/)[^&?\s]+/gi,'$1[redacted]')).catch(()=>{}); }
    res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(e.http ? { connected: false, error: e.message, error_bn: e.bn || e.message, code: e.code || '' } : { connected: false, error: 'Server error. Please try again; if it keeps happening, check Vercel logs and Environment Variables (Redis, ADMIN_PASSWORD, SESSION_SECRET).', error_bn: 'সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন; বারবার হলে Vercel logs ও Environment Variables (Redis, ADMIN_PASSWORD, SESSION_SECRET) দেখুন।', code: 'SERVER_ERROR' }));
  }
};

module.exports.normalizeSmsSenders = normalizeSmsSenders;
module.exports.senderAllowed = senderAllowed;
module.exports.normSenderName = normSenderName;
module.exports.normSenderNumber = normSenderNumber;
module.exports.normalizeType = normalizeType;
module.exports.defSteps = defSteps;
module.exports.METHOD_TYPES = METHOD_TYPES;
module.exports.normalizeOrigin = v => String(v || '').trim().replace(/\/+$/, '');
module.exports.planLimits = planLimits;
module.exports.planState = planState;
module.exports.parseManualSms = parseManualSms;
module.exports.normVerifyMode = normVerifyMode;
module.exports.methodKind = methodKind;
module.exports.CRYPTO_KEYS = CRYPTO_KEYS;
module.exports.BANK_KEYS = BANK_KEYS;
module.exports.PROCESSOR_KEYS = PROCESSOR_KEYS;
module.exports.isBankKey = isBankKey;
module.exports.WALLET_KEYS = WALLET_KEYS;
