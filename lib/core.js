'use strict';
const crypto = require('crypto');
const R = require('./redis');
const { parseSms, last10 } = require('./sms');
const ENV = process.env;
const SECRET = () => { if (ENV.SESSION_SECRET) return ENV.SESSION_SECRET; if (ENV.LOCAL_TEST === '1') return 'local-test-only-secret'; const e = new Error('SESSION_SECRET is not set on the server. Set it in Vercel Environment Variables, then redeploy.'); e.http = 503; e.code = 'SESSION_SECRET_MISSING'; e.bn = 'সার্ভারে SESSION_SECRET সেট করা হয়নি। Vercel Environment Variables-এ বসিয়ে আবার deploy করুন।'; throw e; };
const SITE = () => ENV.SITE_NAME || 'MyPay';
// --- গ্লোবাল সেটিংস (অ্যাডমিন প্যানেল থেকে বদলানো যায়) ---
const GLOBAL_DEF = { siteName:'', supportWhatsapp:'8801830420737', supportTelegram:'joy_gobinda_roy', supportEmail:'', banglaQr:'', maintenance:'', registrationOpen:'1', trialDays:'3', priceStarter:'499', pricePro:'999', priceBusiness:'1499', announcement:'', announcementEn:'', referralDays:'3', suspiciousAmount:'50000', contentHomeTitle:'', contentHomeTitleBn:'', contentHomeSub:'', contentHomeSubBn:'', contentFaq:'', contentPricingNote:'', contentPricingNoteBn:'' };
async function getGlobal(){ const g = await R.hgetall('global:settings') || {}; return { ...GLOBAL_DEF, ...g }; }
const siteName = g => (g && g.siteName) || SITE();
const planPrices = g => ({ starter:Number(g.priceStarter)||499, pro:Number(g.pricePro)||999, business:Number(g.priceBusiness)||1499 });
const METHOD_TYPES = ['Personal','Merchant','Agent','Bangla QR'];
function normalizeType(v){ const k=String(v||'').toLowerCase().replace(/[^a-z]/g,'');
  if(['merchant','payment','merchantpayment'].includes(k)) return 'Merchant';
  if(['agent','cashin','agentcashin'].includes(k)) return 'Agent';
  if(['banglaqr','qr','qrcode','bangla'].includes(k)) return 'Bangla QR';
  return 'Personal'; }
const csvCell = v => '"' + String(v==null?'':v).replace(/"/g,'""') + '"';
const toCsv = rows => rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
async function pushNotif(uid,type,title,titleBn,body){ try{ const n={id:rand(4),type,title,titleBn,body:String(body||''),at:Date.now(),read:''}; await R.lpush('notif:'+uid, JSON.stringify(n)); await R.ltrim('notif:'+uid,0,49);}catch{} }
async function pushActivity(type, detail, uid){ try{ await R.lpush('admin:activity', JSON.stringify({id:rand(4),type,detail:String(detail||'').slice(0,200),uid:uid||'',at:Date.now()})); await R.ltrim('admin:activity',0,99);}catch{} }
async function pushSuspicious(type, detail, ref, uid, amount){ try{ await R.lpush('admin:suspicious', JSON.stringify({id:rand(4),type,detail:String(detail||'').slice(0,250),ref:ref||'',uid:uid||'',amount:Number(amount)||0,at:Date.now()})); await R.ltrim('admin:suspicious',0,99);}catch{} }
const money = v => Math.round(Number(v)*100)/100;
function sanitizeWallets(src){
  const w={}; src=(src&&typeof src==='object')?src:{};
  for(const k of WALLET_KEYS){ const x=src[k]||{}; const num=String(x.number||'').replace(/[^0-9+\- ]/g,'').trim().slice(0,40); const tp=k==='bank'?'Personal':normalizeType(x.type);
    const min=k==='bank'?6:10;
    if(tp!=='Bangla QR'&&num&&num.replace(/\D/g,'').length<min) fail(422,k+' number looks too short',k+' নম্বরটি ছোট মনে হচ্ছে');
    w[k]={number:tp==='Bangla QR'?'':num,type:tp,enabled:x.enabled===false?false:true};
    if(k==='bank'){ w[k].bankName=String(x.bankName||'').trim().slice(0,80); w[k].branch=String(x.branch||'').trim().slice(0,80); w[k].accountName=String(x.accountName||'').trim().slice(0,80); }
  }
  return w;
}
async function ensureRefCode(uid, us){
  us=us||await R.hgetall('user:'+uid)||{};
  if(us.refCode){ await R.set('refcode:'+us.refCode, String(uid)); return us.refCode; }
  for(let i=0;i<20;i++){ const code=rand(4).toUpperCase(); if((await R.set('refcode:'+code,String(uid),'NX'))!==null){ await R.hset('user:'+uid,{refCode:code}); return code; } }
  const code=rand(6).toUpperCase(); await R.set('refcode:'+code,String(uid)); await R.hset('user:'+uid,{refCode:code}); return code;
}
async function applyReferral(newId, codeIn, g){
  const own=await ensureRefCode(newId);
  const code=String(codeIn||'').trim().toUpperCase(); if(!code||code===own) return own;
  const refUid=await R.get('refcode:'+code); if(!refUid||String(refUid)===String(newId)) return own;
  const referrer=await R.hgetall('user:'+refUid); if(!referrer) return own;
  const days=Math.max(0,Number(g&&g.referralDays)||3); if(!days) return own;
  const me=await R.hgetall('user:'+newId)||{};
  await R.hset('user:'+newId,{referredBy:String(refUid),referralApplied:'1',referralDaysEarned:Number(me.referralDaysEarned||0)+days,trialEnds:Math.max(Date.now(),Number(me.trialEnds||0))+days*864e5});
  await R.hset('user:'+refUid,{referralCount:Number(referrer.referralCount||0)+1,referralDaysEarned:Number(referrer.referralDaysEarned||0)+days,trialEnds:Math.max(Date.now(),Number(referrer.trialEnds||0))+days*864e5});
  await pushNotif(refUid,'referral','Referral bonus: +'+days+' trial day(s)','রেফারেল বোনাস: +'+days+' দিন ট্রায়াল','');
  await pushActivity('referral','user '+newId+' via '+code,newId);
  return own;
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
const pubInvoice = inv => inv && ({ref:inv.ref,uid:inv.uid,customer:inv.customer||'',phone:inv.phone||'',email:inv.email||'',items:parseJ(inv.items,[]),total:Number(inv.total||0),paidAmount:Number(inv.paidAmount||0),due:Math.max(0,money(Number(inv.total||0)-Number(inv.paidAmount||0))),status:inv.status||'unpaid',note:inv.note||'',dueDate:inv.dueDate||'',created:Number(inv.created||0),storeId:inv.storeId||''});
const pubCoupon = c => c && ({code:c.code,type:c.type,value:Number(c.value||0),minAmount:Number(c.minAmount||0),maxUses:Number(c.maxUses||0),used:Number(c.used||0),expires:Number(c.expires||0),created:Number(c.created||0)});
const pubStore = st => st && ({id:st.id,uid:st.uid,name:st.name||'',businessName:st.businessName||'',wallets:parseJ(st.wallets,{}),smsSenders:normalizeSmsSenders(parseJ(st.smsSenders,[])),created:Number(st.created||0)});
async function loadStore(uid, storeId){
  if(!storeId) return null;
  const st=await R.hgetall('store:'+String(storeId).replace(/[^A-Za-z0-9]/g,''));
  if(!st||st.deleted==='1'||String(st.uid)!==String(uid)) fail(404,'Store not found','স্টোর পাওয়া যায়নি');
  return st;
}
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
const SENDER_ALIASES = { bkash:'bkash', nagad:'nagad', rocket:'rocket', dbblrocket:'rocket', rocketdbbl:'rocket', upay:'upay', tap:'tap', trustaxiatapay:'tap', okwallet:'okwallet', ok:'okwallet' };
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

const WALLET_KEYS = ['bkash', 'nagad', 'rocket', 'upay', 'tap', 'okwallet', 'bank'];
const PLANS = { trial: { name: 'Free Trial', days: 3, links: 100000, devices: 2 }, starter: { name: 'Starter', price: 499, links: 100, devices: 1 }, pro: { name: 'Pro', price: 999, links: 100000, devices: 5 }, business: { name: 'Business', price: 1499, links: 100000, devices: 10 } };
function planState(us) {
  const now = Date.now();
  const trialEnds = Number(us.trialEnds || 0) || (Number(us.created || now) + 3 * 864e5);
  const plan = us.plan || ''; const planExpires = Number(us.planExpires || 0);
  if (plan && PLANS[plan] && planExpires > now) return { plan, label: PLANS[plan].name, active: true, trial: false, expires: planExpires, trialEnds, links: PLANS[plan].links, devices: PLANS[plan].devices };
  if (now < trialEnds) return { plan: 'trial', label: 'Free Trial', active: true, trial: true, expires: trialEnds, trialEnds, links: PLANS.trial.links, devices: PLANS.trial.devices };
  return { plan: plan || 'none', label: plan ? PLANS[plan].name : 'No plan', active: false, trial: false, expires: planExpires || trialEnds, trialEnds, links: 0, devices: 0 };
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
  if (ENV.SMTP_HOST && (ENV.SMTP_FROM || ENV.EMAIL_FROM)) return sendSmtp(to, subject, text);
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
async function merchantMethods(uid, storeId) {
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
  const bankW = wallets.bank || {};
  return ms.filter(m => m.enabled === '1' || (m.key === 'bank' && bankW.number && bankW.enabled !== false)).map(m => {
    const w = wallets[m.key] || {};
    const mtype = m.key === 'bank' ? 'Personal' : normalizeType(w.type || m.mtype);
    const isQr = mtype === 'Bangla QR';
    const qrId = isQr ? (us.banglaQr || m.qr || g.banglaQr || '') : (m.qr || '');
    const number = isQr ? '' : String(w.number || m.number || '').trim();
    const configured = isQr ? !!qrId : !!(number || m.qr);
    const custom = m.stepsCustom === '1' && normalizeType(m.mtype) === mtype && m.key !== 'bank';
    const bankName = m.key === 'bank' ? String(w.bankName || '') : '';
    const branch = m.key === 'bank' ? String(w.branch || '') : '';
    const accountName = m.key === 'bank' ? String(w.accountName || '') : '';
    const fillBank = t => String(t || '').replace(/\{bankName\}/g, bankName || m.name).replace(/\{branch\}/g, branch || '-').replace(/\{accountName\}/g, accountName || '-');
    return { key:m.key, name: bankName || m.name, color:m.color, logo:m.logo, enabled:true, number, mtype, mlabel:m.mlabel||'',
      bankName, branch, accountName,
      steps: fillBank(custom ? m.steps : defSteps(m.key,'bn',mtype)), stepsEn: fillBank(custom ? m.stepsEn : defSteps(m.key,'en',mtype)),
      qr: qrId ? '/api/media/' + qrId : '', qrSource: isQr ? (us.banglaQr?'user':m.qr?'method':g.banglaQr?'global':'') : (m.qr?'method':''),
      configured, merchantQr: !!qrId, needsBanglaQr: isQr && !qrId };
  });
}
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
  ['mcash', 'mCash', '#00843D', 0, 'svg'], ['surecash', 'SureCash', '#E4002B', 0, 'svg'], ['ucash', 'UCash', '#0057A8', 0, 'svg'],
  ['mycash', 'MyCash', '#6A1B9A', 0, 'svg'], ['ipay', 'iPay', '#00A3E0', 0, 'svg'], ['bank', 'Bank Transfer', '#334155', 0, 'svg']
];
function defSteps(key, l, type) {
  type = normalizeType(type);
  const man = ['mcash', 'surecash', 'ucash', 'mycash', 'ipay', 'bank'].includes(key);
  if (key === 'bank') return (l === 'en'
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
  if (!keys.length) {
    const cmds = []; DEFAULTS.forEach((d, i) => {
      cmds.push(['HSET', 'method:' + d[0], 'key', d[0], 'name', d[1], 'color', d[2], 'number', '', 'mtype', 'Personal', 'mlabel', '', 'stepsCustom', '', 'steps', defSteps(d[0], 'bn', 'Personal'), 'stepsEn', defSteps(d[0], 'en', 'Personal'), 'qr', '', 'logo', 'assets/logos/' + d[0] + '.' + d[4], 'enabled', d[3], 'sort', i]);
      cmds.push(['SADD', 'methods', d[0]]);
    }); await R.pipe(cmds); keys = DEFAULTS.map(d => d[0]);
  }
  return (await R.hgetallMany(keys.map(k => 'method:' + k))).filter(Boolean).sort((a, b) => a.sort - b.sort);
}
const pubMethod = m => { const mt = normalizeType(m.mtype); const custom = m.stepsCustom === '1';
  return { key: m.key, name: m.name, color: m.color, number: mt === 'Bangla QR' ? '' : m.number, mtype: mt, mlabel: m.mlabel || '', stepsCustom: custom,
    steps: custom ? m.steps : defSteps(m.key, 'bn', mt), stepsEn: custom ? m.stepsEn : defSteps(m.key, 'en', mt),
    logo: m.logo, qr: m.qr ? '/api/media/' + m.qr : '', enabled: m.enabled === '1' }; };

// ---------- পেমেন্ট ----------
const pubPay = p => p && ({ ref: p.ref, amount: Number(p.amount), status: p.status, method: p.method || '', sender: p.sender || '', trx: p.trx || '', via: p.via || '', note: p.note || '', created: Number(p.created), expiresAt: Number(p.expiresAt || (Number(p.created) + 15 * 60000)), paidAt: Number(p.paidAt) || 0, returnUrl: p.returnUrl || '', adminNote: p.adminNote || '', callback: p.callback || '', invoiceRef: p.invoiceRef || '', storeId: p.storeId || '', coupon: p.coupon || '', discount: Number(p.discount || 0), customerName: p.customerName || '', customerPhone: p.customerPhone || '', refunded: p.refunded === '1', refundNote: p.refundNote || '' });
async function sendWebhook(uid, url, payloadObj) {
  const body = JSON.stringify(payloadObj);
  const sig = crypto.createHmac('sha256', ENV.WEBHOOK_SECRET || 'change-me').update(body).digest('hex');
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 6000);
  let status = 0, ok = false, err = '';
  try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': sig }, body, signal: ac.signal }); status = r.status; ok = r.ok; }
  catch (e) { err = String(e && e.message || e).slice(0, 120); } finally { clearTimeout(t); }
  const log = { id: rand(4), ref: payloadObj.ref || '', event: payloadObj.event || '', url: String(url).slice(0, 200), status, ok, err, at: Date.now() };
  try { await R.lpush('whlog:' + uid, JSON.stringify(log)); await R.ltrim('whlog:' + uid, 0, 49); } catch {}
  return log;
}
async function webhook(p) {
  let url = p.callback || '';
  if (!url && p.uid) { const us = await R.hgetall('user:' + p.uid) || {}; url = us.webhookUrl || ''; }
  if (!url) return null;
  return sendWebhook(p.uid, url, { event: 'payment.' + p.status, ref: p.ref, amount: Number(p.amount), method: p.method, status: p.status });
}
async function finalize(ref, status, via, trx, note) {
  const p = await R.hgetall('payment:' + ref); if (!p || !['verifying', 'created'].includes(p.status)) return false;
  const upd = { status, via, paidAt: status === 'paid' ? Date.now() : (p.paidAt || '') }; if (trx) upd.trx = trx; if (note) upd.adminNote = String(note).slice(0, 300);
  if (status === 'paid') {   // প্রতিটি সফল পেমেন্টে পরের ডিজাইন (ঘুরে ঘুরে)
    const us = await R.hgetall('user:' + p.uid) || {}; const list = userDesigns(us); const n = await R.incr('rot:' + p.uid);
    upd.design = list[(n - 1) % list.length];
  }
  await R.hset('payment:' + ref, upd); await R.srem('pending', ref);
  if (status === 'paid' && p.invoiceRef) {
    try { const inv = await R.hgetall('invoice:' + p.invoiceRef);
      if (inv && inv.deleted !== '1') { const paidAmount = money(Number(inv.paidAmount || 0) + Number(p.amount || 0) + Number(p.discount || 0));
        const total = Number(inv.total || 0);
        await R.hset('invoice:' + inv.ref, { paidAmount, status: paidAmount >= total - 0.01 ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid') }); }
    } catch {}
  }
  await pushActivity('payment-' + status, ref + ' · ৳' + Number(p.amount), p.uid); await R.lpush('results', ref); await R.ltrim('results', 0, 49);
  await webhook({ ...p, ...upd });
  await pushNotif(p.uid, 'payment', status === 'paid' ? 'Payment successful' : 'Payment failed', status === 'paid' ? 'পেমেন্ট সফল' : 'পেমেন্ট ব্যর্থ', p.ref + ' · ৳' + Number(p.amount) + (note ? ' · ' + note : ''));
  return true;
}
async function autoMatch() {
  const refs = await R.smembers('pending'); let n = 0;
  for (const ref of refs) {
    const p = await R.hgetall('payment:' + ref); if (!p || p.status !== 'verifying') { await R.srem('pending', ref); continue; }
    const ids = await R.smembers('unmatched:' + p.uid); if (!ids.length) continue;
    const recs = await R.hgetallMany(ids.map(i => 'received:' + i));
    const hit = recs.filter(Boolean).find(r => Math.abs(Number(r.amount) - Number(p.amount)) < 0.01 && (p.trx ? r.trx === p.trx : r.s10 === last10(p.sender)));
    if (!hit) continue;
    if (await finalize(ref, 'paid', 'auto', hit.trx)) { await R.hset('received:' + hit.id, { matched: ref }); await R.srem('unmatched:' + p.uid, hit.id); n++; }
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
  const g0 = await getGlobal(); if (g0.maintenance === '1') fail(503, 'The site is under maintenance. Please try again later.', 'সাইটে রক্ষণাবেক্ষণ চলছে। একটু পরে আবার চেষ্টা করুন।');
  if (!isVerified(owner)) fail(403, 'Verify your email first to create payments', 'পেমেন্ট তৈরি করতে আগে ইমেইল যাচাই করুন');
  const ps = planState(owner);
  if (!ps.active) fail(402, 'Your free trial has ended. Choose a plan (Starter/Pro) from Billing to continue creating payment links.', 'আপনার ফ্রি ট্রায়াল শেষ। পেমেন্ট লিংক তৈরি চালিয়ে যেতে Billing থেকে প্ল্যান (Starter/Pro) বাছুন।');
  if (ps.plan === 'starter') {
    const refs = await R.zrange('user:' + uid + ':payments', 0, -1); const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    if (pays.filter(x => Number(x.created) >= monthStart.getTime()).length >= PLANS.starter.links) fail(402, 'Starter plan limit reached (100 payment links this month). Upgrade to Pro.', 'Starter প্ল্যানের সীমা শেষ (এই মাসে ১০০টি লিংক)। Pro-তে আপগ্রেড করুন।');
  }
  if (callback && !/^https?:\/\//i.test(callback)) callback = '';
  if (returnUrl && !/^https?:\/\//i.test(returnUrl)) returnUrl = '';
  const ref = 'P' + rand(6).toUpperCase();
  await R.hset('payment:' + ref, { ref, uid, amount, status: 'created', method: '', sender: '', trx: '', via: '', note: String(note || '').slice(0, 200), callback: callback || '', returnUrl: returnUrl || '', created: Date.now(), expiresAt: Date.now() + 15 * 60000,
    invoiceRef: String(opts.invoiceRef || ''), storeId: String(opts.storeId || ''), coupon: String(opts.coupon || ''), discount: Number(opts.discount || 0),
    customerName: String(opts.customerName || '').slice(0, 100), customerPhone: String(opts.customerPhone || '').replace(/[^0-9+]/g, '').slice(0, 15) });
  await R.zadd('user:' + uid + ':payments', Date.now(), ref);
  if (opts.coupon) { try { const c = await R.hgetall('coupon:' + uid + ':' + String(opts.coupon).toUpperCase()); if (c) await R.hset('coupon:' + uid + ':' + String(opts.coupon).toUpperCase(), { used: Number(c.used || 0) + 1 }); } catch {} }
  const suspAmt = Number(g0.suspiciousAmount) || 50000;
  if (amount >= suspAmt) await pushSuspicious('large-amount', 'Payment ৳' + amount + ' is at/above ৳' + suspAmt, ref, uid, amount);
  await pushActivity(opts.source || 'payment-create', ref + ' · ৳' + amount, uid);
  return ref;
}
async function loadPay(ref) {
  const p = await R.hgetall('payment:' + String(ref || '').replace(/[^A-Z0-9]/gi, ''));
  if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
  const exp = Number(p.expiresAt || (Number(p.created) + 15 * 60000));
  if (p.status === 'created' && Date.now() > exp) { p.status = 'expired'; p.expiresAt = exp; await R.hset('payment:' + p.ref, { status: 'expired', expiresAt: exp }); }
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
async function storeSms(d, message) {
  const r = parseSms(message); if (!r.ok) return { connected: true, ignored: true };
  if (r.trx && (await R.set('rtrx:' + d.uid + ':' + r.trx, '1', 'NX')) === null) return { connected: true, duplicate: true };
  const id = await R.incr('seq:received');
  await R.hset('received:' + id, { id, uid: d.uid, deviceId: d.id, amount: r.amount, sender: r.sender, s10: last10(r.sender), trx: r.trx, matched: '', raw: String(message).slice(0, 600), created: Date.now() });
  await R.sadd('unmatched:' + d.uid, id); await R.lpush('received:all', id); await R.ltrim('received:all', 0, 99);
  return { connected: true, stored: true, matched: await autoMatch() };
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
const needUser = req => { const a = auth(req); if (!a || !a.u) fail(401, 'Please log in', 'লগইন করুন'); if ((a.role === 'view' || a.team) && req.method !== 'GET') fail(403, 'Team view-only access: changes are not allowed', 'টিম ভিউ-অনলি অ্যাক্সেস: কোনো পরিবর্তন করা যাবে না'); return a.u; };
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
const origin = req => ENV.FRONTEND_URL ? ENV.FRONTEND_URL.replace(/\/$/, '') : 'https://' + req.headers.host;

async function route(req) {
  const u = new URL(req.url, 'http://x');
  const q = Object.fromEntries(u.searchParams);
  // Vercel rewrite (/api/:path* -> /api/index?__path=:path*) পথ query-তে পাঠায়;
  // সরাসরি /api/... অনুরোধে পথ pathname-এ থাকে। দুটোই চলবে (local dev সহ)।
  const rawPath = q.__path !== undefined ? String(q.__path) : u.pathname.replace(/^\/api\/?/, '');
  delete q.__path;
  const seg = rawPath.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } }).map(s => s.replace(/\.php$/, ''));
  const m = req.method; const a0 = seg[0] || '', a1 = seg[1] || '';
  const B = (m === 'POST' || m === 'PUT') ? await body(req) : {};

  if (a0 === 'health' && m === 'GET') { const g = await getGlobal(); return { body: { ok: true, site: siteName(g), maintenance: g.maintenance === '1', registrationOpen: g.registrationOpen !== '0', banglaQrSet: !!g.banglaQr, databaseConfigured: R.configured() || ENV.LOCAL_TEST === '1', adminPasswordSet: !!ENV.ADMIN_PASSWORD, emailProviderSet: emailProviderSet(), emailVerification: emailVerificationOn(), totpSet: !!ENV.ADMIN_TOTP_SECRET } }; }
  if (a0 === 'config' && m === 'GET') { const g = await getGlobal(); return { body: { site: siteName(g), supportWhatsapp: g.supportWhatsapp, supportTelegram: g.supportTelegram, supportEmail: g.supportEmail, maintenance: g.maintenance === '1', registrationOpen: g.registrationOpen !== '0', trialDays: Number(g.trialDays) || 3, prices: planPrices(g), announcement: g.announcement, announcementEn: g.announcementEn, referralDays: Number(g.referralDays) || 3, content: { homeTitle: g.contentHomeTitle, homeTitleBn: g.contentHomeTitleBn, homeSub: g.contentHomeSub, homeSubBn: g.contentHomeSubBn, faq: g.contentFaq, pricingNote: g.contentPricingNote, pricingNoteBn: g.contentPricingNoteBn, contentHomeTitle: g.contentHomeTitle, contentHomeTitleBn: g.contentHomeTitleBn, contentHomeSub: g.contentHomeSub, contentHomeSubBn: g.contentHomeSubBn, contentFaq: g.contentFaq, contentPricingNote: g.contentPricingNote, contentPricingNoteBn: g.contentPricingNoteBn } } }; }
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
    let d = await deviceByKey(req.headers['x-device-key'] || B.key || '');
    if (!d && B.pairingCode) { const did = await R.get('pair:' + String(B.pairingCode).replace(/\D/g, '')); if (did) { d = await R.hgetall('device:' + did); if (d) { const u = await R.hgetall('user:' + d.uid); d.uname = u ? u.name : ''; } } }
    if (!d) fail(401, 'Invalid device key or pairing code', 'ডিভাইস key বা pairing code সঠিক নয়');
    const owner = await R.hgetall('user:' + d.uid) || {};
    const from = B.from || B.senderNumber || B.sender || B.address || B.originator || '';
    if (!senderAllowed(await allSmsSenders(d.uid, owner), from)) return { body: { connected: true, ignored: true, reason: 'sender not in merchant SMS sender list' } };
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
    if (!senderAllowed(await allSmsSenders(d.uid, owner), from)) return { body: { connected: true, ignored: true, reason: 'sender not in merchant SMS sender list' } };
    return { body: await storeSms(d, B.message || B.text || B.body || '') };
  }
  // --- মার্চেন্ট API (X-API-Key) ---
  if (a0 === 'create' && m === 'POST') {
    const uid = await apiKeyUid(req.headers['x-api-key'] || ''); if (!uid) fail(401, 'Invalid API key', 'API key সঠিক নয়');
    const storeId = B.store_id || B.storeId || ''; if (storeId) await loadStore(uid, storeId);
    const invoiceRef = B.invoice_ref || B.invoiceRef || '';
    if (invoiceRef) { const inv = await R.hgetall('invoice:' + String(invoiceRef).replace(/[^A-Z0-9]/gi, '')); if (!inv || String(inv.uid) !== String(uid)) fail(404, 'Invoice not found', 'ইনভয়েস পাওয়া যায়নি'); }
    const cp = await resolveUserCoupon(uid, B.coupon, B.amount);
    const ref = await createPayment(uid, cp.total, B.note, B.callback_url, B.return_url, { storeId, invoiceRef, coupon: cp.code, discount: cp.discount, customerName: B.customer_name || B.customerName || '', customerPhone: B.customer_phone || B.customerPhone || '' });
    return { body: { ref, status: 'created', amount: cp.total, discount: cp.discount, checkout_url: origin(req) + '/app.html#/c/' + ref } };
  }
  if (a0 === 'status') {
    const key = req.headers['x-api-key']; const p = await loadPay(q.ref);
    if (key) { const uid = await apiKeyUid(key); if (!uid) fail(401, 'Invalid API key', 'API key সঠিক নয়'); if (String(uid) !== String(p.uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি'); return { body: pubPay(p) }; }
    return { body: { status: p.status } };
  }
  // --- গ্রাহকের চেকআউট (লগইন ছাড়া) ---
  if (a0 === 'methods' && m === 'GET') {
    const g = await getGlobal();
    if (q.ref) { const p0 = await loadPay(q.ref); return { body: { methods: await merchantMethods(p0.uid, p0.storeId), site: siteName(g) } }; }
    return { body: { methods: (await methodsAll()).filter(x => x.enabled === '1').map(x => { const pm = pubMethod(x); const isQr = pm.mtype === 'Bangla QR'; const qrId = x.qr || (isQr ? g.banglaQr : ''); return { ...pm, qr: qrId ? '/api/media/' + qrId : '', configured: isQr ? !!qrId : !!(x.number || x.qr), needsBanglaQr: isQr && !qrId }; }), site: siteName(g) } };
  }
  if (a0 === 'payment' && !a1 && m === 'GET') {
    const p = await loadPay(q.ref); const us = await R.hgetall('user:' + p.uid) || {};
    const mms = await merchantMethods(p.uid, p.storeId);
    let storeName = ''; if (p.storeId) { const st = await R.hgetall('store:' + p.storeId); if (st && st.deleted !== '1') storeName = st.businessName || st.name || ''; }
    const sel = mms.find(x => x.key === p.method);
    const payload = sel && sel.number ? (sel.name + ' ' + sel.number.replace(/\D/g, '') + ' Amount ' + Number(p.amount).toFixed(2) + ' BDT Ref ' + p.ref) : '';
    const g = await getGlobal();
    return { body: { ...pubPay(p), design: DESIGN_RE.test(p.design || '') ? p.design : userDesigns(us)[0], merchant: storeName || us.businessName || us.name || '', merchantLogo: us.logo ? '/api/media/' + us.logo : '', brandColor: /^#[0-9a-f]{6}$/i.test(us.brandColor || '') ? us.brandColor : '', site: siteName(g), methods: mms, qrPayload: payload, qrSvg: sel && !sel.qr && sel.mtype !== 'Bangla QR' ? qrSvg(payload) : '' } };
  }
  if (a0 === 'payment' && a1 === 'cancel' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status !== 'created') fail(409, 'This payment cannot be cancelled now', 'এই পেমেন্ট এখন বাতিল করা যাবে না');
    await R.hset('payment:' + p.ref, { status: 'cancelled' }); return { body: { ok: true, status: 'cancelled' } };
  }
  if (a0 === 'payment' && a1 === 'method' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status !== 'created') fail(409, 'Payment already submitted', 'পেমেন্ট ইতিমধ্যে জমা হয়েছে');
    if (p.status === 'expired') fail(410, 'This payment link has expired (15 minutes). Ask the merchant for a new link.', 'এই পেমেন্ট লিংকের মেয়াদ শেষ (১৫ মিনিট)। মার্চেন্টের কাছে নতুন লিংক চান।');
    const me = (await merchantMethods(p.uid, p.storeId)).find(x => x.key === B.method); if (!me) fail(422, 'Choose a payment method', 'একটি পেমেন্ট মাধ্যম বাছাই করুন');
    if (!me.configured && me.needsBanglaQr) fail(422, 'Bangla QR is not uploaded yet. Please choose another method or contact the merchant. (Admin/Merchant: upload one Bangla QR image in Method settings / Settings — the same QR works for all MFS.)', 'Bangla QR এখনো আপলোড করা হয়নি। অন্য মাধ্যম বাছুন অথবা মার্চেন্টের সাথে যোগাযোগ করুন। (অ্যাডমিন/মার্চেন্ট: মাধ্যম সেটিংস / সেটিংস থেকে একটি Bangla QR ছবি আপলোড করুন — একই QR সব MFS-এ চলবে।)');
    if (!me.configured) fail(422, me.name + ' is not set up by this merchant yet. Please choose another method or contact the merchant. (Merchant: add your ' + me.name + ' number in Dashboard > Settings > Wallet numbers.)', 'এই মার্চেন্ট এখনো ' + me.name + ' সেট করেননি। অন্য মাধ্যম বাছুন অথবা মার্চেন্টের সাথে যোগাযোগ করুন। (মার্চেন্ট: ড্যাশবোর্ড > সেটিংস > ওয়ালেট নম্বরে আপনার ' + me.name + ' নম্বর বসান।)');
    await R.hset('payment:' + p.ref, { method: me.key }); return { body: { ok: true } };
  }
  if (a0 === 'payment' && a1 === 'submit' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status === 'expired') fail(410, 'This payment link has expired. Ask the merchant for a new link.', 'এই পেমেন্ট লিংকের মেয়াদ শেষ। মার্চেন্টের কাছে নতুন লিংক চান।'); if (p.status !== 'created' || !p.method) fail(409, 'Payment cannot be submitted. Choose a method first.', 'পেমেন্ট জমা দেওয়া যাবে না। আগে মাধ্যম বাছাই করুন।');
    const snd = String(B.sender || '').replace(/\D/g, ''); const trx = String(B.trx || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (snd.length < 10) fail(422, 'Enter the number you sent the money from correctly', 'যে নম্বর থেকে টাকা পাঠিয়েছেন সেটি সঠিকভাবে দিন');
    if (trx && !/^[A-Z0-9]{6,20}$/.test(trx)) fail(422, 'Transaction ID is not valid (leave it blank if you do not know it)', 'Transaction ID সঠিক নয় (না জানলে ঘরটি ফাঁকা রাখুন)');
    await R.hset('payment:' + p.ref, { sender: snd, trx, status: 'verifying' }); await R.sadd('pending', p.ref); await checkDupTrx({ ...p, sender: snd, trx }); await checkSenderSuspicious({ ...p, sender: snd, trx }); await autoMatch();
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
    if (g.maintenance === '1') fail(503, 'The site is under maintenance. Please try again later.', 'সাইটে রক্ষণাবেক্ষণ চলছে। একটু পরে আবার চেষ্টা করুন।');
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
    const base = { id, name, email, phone, pass: hashPass(pass), created: Date.now(), trialEnds: Date.now() + (Number(g.trialDays) || 3) * 864e5, plan: '', planExpires: '', wallets: '{}', smsNumbers: '[]', smsSenders: '[]', businessName: '', paymentLink: '' };
    if (!emailVerificationOn()) {
      // SMTP/Resend সেট নেই: OTP ছাড়াই অ্যাকাউন্ট চালু, সরাসরি dashboard + API key
      await R.hset('user:' + id, { ...base, verified: '1', verifyHash: '', verifyExp: '' });
      await R.sadd('users:all', id);
      const refCode = await applyReferral(id, B.refCode || B.referral || B.ref, g);
      await pushActivity('register', email, id);
      const apiKey = await issueApiKey(id);
      return { body: { ok: true, needsVerification: false, emailVerification: false, email, refCode, token: sign({ u: String(id) }, 30 * 86400), user: { name, email }, apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } };
    }
    const code = String(crypto.randomInt(100000, 1000000));
    await R.hset('user:' + id, { ...base, verified: '', verifyHash: sha(code), verifyExp: Date.now() + 10 * 60000 });
    await R.sadd('users:all', id);
    const refCode = await applyReferral(id, B.refCode || B.referral || B.ref, g);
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
    if (isVerified(us)) {
      let apiKey = '';
      if (!us.apiKeyHash && !us.apiKey && us.apiKeyRevoked !== '1') { await R.hset('user:' + id, { verified: '1', verifyHash: '', verifyExp: '' }); await R.del('admincode:' + email); apiKey = await issueApiKey(id); }
      return { body: { token: sign({ u: String(id) }, 30 * 86400), user: { name: us.name, email: us.email }, ...(apiKey ? { apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } : {}) } };
    }
    if (!us.verifyHash || Date.now() > Number(us.verifyExp || 0)) fail(410, 'Verification code expired. Request a new code.', 'যাচাই কোডের মেয়াদ শেষ। নতুন কোড নিন।');
    if (!same(sha(code), us.verifyHash)) fail(401, 'Wrong verification code', 'যাচাই কোড ভুল');
    await R.hset('user:' + id, { verified: '1', verifyHash: '', verifyExp: '' }); await R.del('admincode:' + email);
    const apiKey = await issueApiKey(id);
    return { body: { token: sign({ u: String(id) }, 30 * 86400), user: { name: us.name, email: us.email }, apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } };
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
    await R.hset('user:' + id, { pass: hashPass(pass), resetHash: '', resetExp: '' }); await R.del('adminreset:' + email);
    return { body: { ok: true } };
  }
  if (a0 === 'login' && m === 'POST') {
    await throttle(req, 'login', 20);
    const email = String(B.email || '').trim().toLowerCase();
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    if (!us || !checkPass(String(B.pass || ''), us.pass)) fail(401, 'Incorrect email or password', 'ইমেইল বা পাসওয়ার্ড ভুল');
    if (us.suspended === '1') fail(403, 'Your account is suspended. Contact support.', 'আপনার অ্যাকাউন্ট স্থগিত করা হয়েছে। সাপোর্টে যোগাযোগ করুন।');
    if (!isVerified(us)) { const e = new HttpError(403, 'Verify your email first. Enter the 6-digit code sent to ' + email + '.', 'আগে ইমেইল যাচাই করুন। ' + email + '-এ পাঠানো ৬ সংখ্যার কোড দিন।'); e.code = 'EMAIL_NOT_VERIFIED'; throw e; }
    if (us.apiKey && !us.apiKeyHash) await apiKeyUid(us.apiKey); // legacy key hash migration
    let apiKey = '';
    if (!emailVerificationOn() && us.verified !== '1') await R.hset('user:' + id, { verified: '1', verifyHash: '', verifyExp: '' }); // আগে আটকে থাকা unverified ইউজার চালু হয়ে যাবে
    if (!us.apiKeyHash && !us.apiKey && us.apiKeyRevoked !== '1') apiKey = await issueApiKey(id);
    await pushActivity('login', us.email, id);
    return { body: { token: sign({ u: String(id) }, 30 * 86400), user: { name: us.name, email: us.email }, ...(apiKey ? { apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } : {}) } };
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
    const ps = planState(us); const g = await getGlobal(); const prices = planPrices(g);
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
    devs.forEach(d => { if (!online(d)) alerts.push({ type: 'device', title: 'Device offline: ' + d.name, titleBn: 'ডিভাইস সংযুক্ত নয়: ' + d.name }); });
    const refCode = await ensureRefCode(uid, us);
    const shopRaw = await R.hgetall('shop:' + uid);
    const shop = shopRaw && shopRaw.slug ? { slug: shopRaw.slug, name: shopRaw.name || '', desc: shopRaw.desc || '', enabled: shopRaw.enabled !== '0' } : null;
    const storeIds = await R.smembers('user:' + uid + ':stores');
    const stores = (await R.hgetallMany(storeIds.map(i => 'store:' + i))).filter(x => x && x.deleted !== '1').map(pubStore);
    const authInfo = auth(req) || {};
    return { body: { shop, refCode, referral: { code: refCode, referrals: Number(us.referralCount || 0), daysEarned: Number(us.referralDaysEarned || 0) }, stores, teamRole: authInfo.role === 'view' ? 'view' : 'owner', teamEmail: authInfo.team || '', user: { name: us.name, email: us.email, phone: us.phone || '', businessName: us.businessName || '', verified: isVerified(us), apiKeyMasked: us.apiKeyLast4 ? ('ak_••••••••' + us.apiKeyLast4) : '', apiKeyLast4: us.apiKeyLast4 || '', hasApiKey: !!(us.apiKeyHash || us.apiKey), designs: userDesigns(us), design: userDesigns(us)[0], suspended: us.suspended === '1', apiCalls: Number(us.apiCalls || 0), apiLastUsed: Number(us.apiLastUsed || 0), logo: us.logo ? '/api/media/' + us.logo : '', brandColor: us.brandColor || '', webhookUrl: us.webhookUrl || '', nextDesign: userDesigns(us)[Number((await R.get('rot:' + uid)) || 0) % userDesigns(us).length] },
      settings: { businessName: us.businessName || '', phone: us.phone || '', wallets: parseJ(us.wallets, {}), paymentLink: us.paymentLink || '', smsSenders: smsSendersOf(us), smsNumbers: smsSendersOf(us).map(x => x.number).filter(Boolean), banglaQr: us.banglaQr ? '/api/media/' + us.banglaQr : '', logo: us.logo ? '/api/media/' + us.logo : '', brandColor: us.brandColor || '', webhookUrl: us.webhookUrl || '' },
      plan: { ...ps, planRequest: us.planRequest || '', plans: { trial: PLANS.trial, starter: { ...PLANS.starter, price: prices.starter }, pro: { ...PLANS.pro, price: prices.pro }, business: { ...PLANS.business, price: prices.business } }, usage: { linksThisMonth, linksLimit: ps.plan === 'starter' ? PLANS.starter.links : 0, devices: devs.length, devicesLimit: ps.devices } }, chart: { days, byMethod }, notifications: notifs, unread: notifs.filter(n => !n.read).length, alerts, webhookLog: whlog, announcement: g.announcement, announcementEn: g.announcementEn, support: { whatsapp: g.supportWhatsapp, telegram: g.supportTelegram, email: g.supportEmail },
      stats: st, payments: pays.map(p => ({ ...pubPay(p), checkoutUrl: origin(req) + '/app.html#/c/' + p.ref })), methods: Object.fromEntries(ms.map(x => [x.key, x.name])),
      devices: devs.map(d => ({ id: d.id, name: d.name, apiKeyMasked: d.apiKeyLast4 ? ('dk_••••••••' + d.apiKeyLast4) : (d.apiKey ? ('dk_••••••••' + String(d.apiKey).slice(-4)) : ''), online: !!online(d), lastSeen: Number(d.lastSeen || 0) * 1000, created: Number(d.created || 0) })), site: siteName(g) } };
  }
  if (a0 === 'settings' && m === 'POST') {
    const uid = needUser(req); const upd = {};
    if (B.businessName !== undefined) upd.businessName = String(B.businessName).trim().slice(0, 100);
    if (B.name !== undefined && String(B.name).trim()) upd.name = String(B.name).trim().slice(0, 100);
    if (B.phone !== undefined) upd.phone = String(B.phone).replace(/[^0-9+]/g, '').slice(0, 15);
    if (B.paymentLink !== undefined) { const v = String(B.paymentLink).trim().slice(0, 300); if (v && !/^https?:\/\//i.test(v)) fail(422, 'Payment link must start with https://', 'পেমেন্ট লিংক https:// দিয়ে শুরু হতে হবে'); upd.paymentLink = v; }
    if (B.wallets !== undefined) upd.wallets = JSON.stringify(sanitizeWallets(B.wallets));
    if (B.smsSenders !== undefined || B.smsNumbers !== undefined) {
      const list = normalizeSmsSenders(B.smsSenders !== undefined ? B.smsSenders : B.smsNumbers);
      upd.smsSenders = JSON.stringify(list);
      upd.smsNumbers = JSON.stringify(list.map(x => x.number).filter(Boolean)); // পুরনো ফরম্যাটের সাথে মিল রাখতে
    }
    if (B.brandColor !== undefined) { const v = String(B.brandColor).trim(); if (v && !/^#[0-9a-f]{6}$/i.test(v)) fail(422, 'Brand colour must be like #4f46e5', 'ব্র্যান্ড রঙ #4f46e5-এর মতো হতে হবে'); upd.brandColor = v; }
    if (B.webhookUrl !== undefined) { const v = String(B.webhookUrl).trim().slice(0, 300); if (v && !/^https?:\/\//i.test(v)) fail(422, 'Webhook URL must start with https://', 'Webhook URL https:// দিয়ে শুরু হতে হবে'); upd.webhookUrl = v; }
    const curUs = await R.hgetall('user:' + uid) || {};
    if (B.delBanglaQr && curUs.banglaQr) { await R.del('media:' + curUs.banglaQr); upd.banglaQr = ''; }
    if (B.banglaQr) { const id = await saveImage(B.banglaQr); if (curUs.banglaQr) await R.del('media:' + curUs.banglaQr); upd.banglaQr = id; }
    if (B.delLogo && curUs.logo) { await R.del('media:' + curUs.logo); upd.logo = ''; }
    if (B.logo) { const id = await saveImage(B.logo); if (curUs.logo) await R.del('media:' + curUs.logo); upd.logo = id; }
    await R.hset('user:' + uid, upd); return { body: { ok: true } };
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
    return { body: { payments: pays.slice(0, 200).map(p => ({ ...pubPay(p), checkoutUrl: origin(req) + '/app.html#/c/' + p.ref })) } };
  }
  if (a0 === 'payments' && a1 === 'detail' && m === 'GET') {
    const uid = needUser(req); const p = await loadPay(q.ref); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    const wh = (await R.lrange('whlog:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(x => x && x.ref === p.ref);
    return { body: { payment: { ...pubPay(p), checkoutUrl: origin(req) + '/app.html#/c/' + p.ref }, webhookLog: wh } };
  }
  if (a0 === 'payments' && a1 === 'webhook-retry' && m === 'POST') {
    const uid = needUser(req); const p = await loadPay(B.ref); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    const log = await webhook(p); if (!log) fail(422, 'No webhook URL set for this payment/account', 'এই পেমেন্ট/অ্যাকাউন্টে webhook URL সেট নেই');
    return { body: { ok: log.ok, status: log.status, log } };
  }
  if (a0 === 'design' && m === 'POST') {
    const uid = needUser(req); const want = Array.isArray(B.designs) ? B.designs : (B.design ? [B.design] : []);
    const list = DESIGN_ORDER.filter(d => want.includes(d));
    if (!list.length || want.some(d => !DESIGN_RE.test(String(d)))) fail(422, 'Choose at least one valid design', 'কমপক্ষে একটি সঠিক ডিজাইন বাছুন');
    await R.hset('user:' + uid, { designs: list.join(','), design: list[0] }); return { body: { ok: true, designs: list } };
  }
  if (a0 === 'payments' && m === 'POST' && !a1) {
    const uid = needUser(req);
    if (B.storeId) await loadStore(uid, B.storeId);
    let amount = B.amount, invoiceRef = B.invoiceRef || '';
    if (invoiceRef) { const inv = await R.hgetall('invoice:' + String(invoiceRef).replace(/[^A-Z0-9]/gi, '')); if (!inv || inv.deleted === '1' || String(inv.uid) !== String(uid)) fail(404, 'Invoice not found', 'ইনভয়েস পাওয়া যায়নি'); if (amount === undefined || amount === '') amount = Math.max(0, Number(inv.total || 0) - Number(inv.paidAmount || 0)); }
    const cp = await resolveUserCoupon(uid, B.coupon, amount);
    const ref = await createPayment(uid, cp.total, B.note, B.callback_url || B.callback || '', B.return_url || B.returnUrl || '', { storeId: B.storeId || '', invoiceRef, coupon: cp.code, discount: cp.discount, customerName: B.customerName || '', customerPhone: B.customerPhone || '' });
    return { body: { ref, amount: cp.total, discount: cp.discount, checkoutUrl: origin(req) + '/app.html#/c/' + ref } };
  }
  if (a0 === 'payments' && a1 === 'act' && m === 'POST') {
    const uid = needUser(req); const p = await loadPay(B.ref); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    await finalize(p.ref, B.act === 'paid' ? 'paid' : 'failed', 'manual', '', B.note); return { body: { ok: true } };
  }
  if (a0 === 'devices' && m === 'POST' && !a1) {
    const uid = needUser(req); const name = String(B.name || '').trim().slice(0, 60); if (!name) fail(422, 'Enter a device name', 'ডিভাইসের নাম দিন');
    const owner = await R.hgetall('user:' + uid) || {}; const ps = planState(owner);
    const existing = await R.smembers('user:' + uid + ':devices');
    if (ps.active && existing.length >= ps.devices) fail(402, 'Your plan allows ' + ps.devices + ' SMS device(s). Upgrade for more.', 'আপনার প্ল্যানে ' + ps.devices + 'টি SMS ডিভাইস চলবে। বেশি চাইলে আপগ্রেড করুন।');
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
    return { body: { ok: true, pairingCode: code, expiresInMinutes: 10, webhook: origin(req) + '/api/sms/webhook' } };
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
    let ref = 'INV' + rand(5).toUpperCase();
    while (await R.hgetall('invoice:' + ref)) ref = 'INV' + rand(5).toUpperCase();
    const inv = { ref, uid: String(uid), customer, phone: String(B.phone || '').replace(/[^0-9+]/g, '').slice(0, 15), email: String(B.email || '').trim().toLowerCase().slice(0, 100), items: JSON.stringify(items), total, paidAmount: 0, status: 'unpaid', note: String(B.note || '').slice(0, 300), dueDate: String(B.dueDate || '').slice(0, 30), created: Date.now(), storeId: String(B.storeId || ''), deleted: '' };
    await R.hset('invoice:' + ref, inv); await R.zadd('user:' + uid + ':invoices', Date.now(), ref);
    return { body: { invoice: { ...pubInvoice(inv), link: origin(req) + '/app.html#/invoice/' + ref } } };
  }
  if (a0 === 'invoices' && m === 'GET' && !a1) {
    const uid = needUser(req);
    const refs = await R.zrevrange('user:' + uid + ':invoices', 0, 499);
    const list = (await R.hgetallMany(refs.map(r => 'invoice:' + r))).filter(x => x && x.deleted !== '1').map(x => ({ ...pubInvoice(x), link: origin(req) + '/app.html#/invoice/' + x.ref }));
    return { body: { invoices: list } };
  }
  if (a0 === 'invoice' && m === 'GET') {
    const inv = await R.hgetall('invoice:' + String(q.ref || '').replace(/[^A-Z0-9]/gi, ''));
    if (!inv || inv.deleted === '1') fail(404, 'Invoice not found', 'ইনভয়েস পাওয়া যায়নি');
    const us = await R.hgetall('user:' + inv.uid) || {};
    return { body: { invoice: pubInvoice(inv), merchant: { name: us.businessName || us.name || '', businessName: us.businessName || '', logo: us.logo ? '/api/media/' + us.logo : '', brandColor: us.brandColor || '' } } };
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
    return { body: { ref, amount: cp.total, discount: cp.discount, checkoutUrl: origin(req) + '/app.html#/c/' + ref } };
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
      return { body: { ref, amount, due, checkoutUrl: origin(req) + '/app.html#/c/' + ref } };
    }
    const p = await loadPay(rawRef); if (String(p.uid) !== String(uid)) fail(404, 'Payment or invoice not found', 'পেমেন্ট বা ইনভয়েস পাওয়া যায়নি');
    const amount = money(Number(B.amount));
    if (!isFinite(amount) || amount < 1) fail(422, 'Amount must be at least ৳1', 'পরিমাণ কমপক্ষে ৳১ হতে হবে');
    const ref = await createPayment(uid, amount, (p.note || '') + ' (partial)', '', '', { invoiceRef: p.invoiceRef || '', storeId: p.storeId || '', customerName: p.customerName || '', customerPhone: p.customerPhone || p.sender || '' });
    return { body: { ref, amount, checkoutUrl: origin(req) + '/app.html#/c/' + ref } };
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
    return { body: { shop: { slug: shop.slug, name: shop.name, desc: shop.desc, enabled: shop.enabled === '1', link: origin(req) + '/app.html#/shop/' + slug } } };
  }
  if (a0 === 'shop' && m === 'GET' && !a1) {
    const uid = needUser(req); const cur = await R.hgetall('shop:' + uid);
    return { body: { shop: cur && cur.slug ? { slug: cur.slug, name: cur.name || '', desc: cur.desc || '', enabled: cur.enabled !== '0', link: origin(req) + '/app.html#/shop/' + cur.slug } : null } };
  }
  if (a0 === 'shop' && a1 === 'page' && m === 'GET') {
    const slug = String(q.slug || '').trim().toLowerCase();
    const uid = await R.get('shopslug:' + slug);
    const shop = uid ? await R.hgetall('shop:' + uid) : null;
    if (!shop || shop.enabled === '0') fail(404, 'Shop not found', 'দোকান পাওয়া যায়নি');
    const us = await R.hgetall('user:' + uid) || {};
    return { body: { shop: { slug: shop.slug, name: shop.name || '', desc: shop.desc || '', merchant: us.businessName || us.name || '', logo: us.logo ? '/api/media/' + us.logo : '', brandColor: us.brandColor || '' } } };
  }
  if (a0 === 'shop' && a1 === 'pay' && m === 'POST') {
    await throttle(req, 'shoppay', 30);
    const slug = String(B.slug || '').trim().toLowerCase();
    const uid = await R.get('shopslug:' + slug);
    const shop = uid ? await R.hgetall('shop:' + uid) : null;
    if (!shop || shop.enabled === '0') fail(404, 'Shop not found', 'দোকান পাওয়া যায়নি');
    const cp = await resolveUserCoupon(uid, B.coupon, B.amount);
    const ref = await createPayment(uid, cp.total, String(B.note || ('Shop: ' + (shop.name || slug))).slice(0, 200), '', '', { storeId: B.storeId || '', coupon: cp.code, discount: cp.discount, customerName: B.customerName || '', customerPhone: B.customerPhone || '', source: 'shop-pay' });
    return { body: { ref, amount: cp.total, discount: cp.discount, checkoutUrl: origin(req) + '/app.html#/c/' + ref } };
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
    await R.hset('invite:' + code, { code, uid: String(uid), email, role: 'view', created: Date.now(), expires: Date.now() + 7 * 864e5 });
    await R.sadd('user:' + uid + ':invites', code);
    return { body: { code, inviteLink: origin(req) + '/app.html#/team/' + code, email, role: 'view' } };
  }
  if (a0 === 'team' && m === 'GET' && !a1) {
    const uid = needUser(req);
    const emails = await R.smembers('user:' + uid + ':team');
    const members = (await R.hgetallMany(emails.map(e => 'teammember:' + uid + ':' + e))).filter(Boolean).map(x => ({ email: x.email, role: x.role || 'view', added: Number(x.added || 0) }));
    const codes = await R.smembers('user:' + uid + ':invites');
    const invites = (await R.hgetallMany(codes.map(c => 'invite:' + c))).filter(x => x && Number(x.expires || 0) > Date.now()).map(x => ({ code: x.code, email: x.email, role: 'view', created: Number(x.created), expires: Number(x.expires), inviteLink: origin(req) + '/app.html#/team/' + x.code }));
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
    await R.hset('teammember:' + inv.uid + ':' + email, { email, role: 'view', added: Date.now() });
    await R.sadd('user:' + inv.uid + ':team', email);
    await R.del('invite:' + code); await R.srem('user:' + inv.uid + ':invites', code);
    return { body: { token: sign({ u: String(inv.uid), team: email, role: 'view' }, 30 * 86400), role: 'view', teamEmail: email, user: { name: owner.name, email: owner.email } } };
  }
  // --- রিমাইন্ডার ---
  if (a0 === 'reminders' && m === 'POST' && !a1) {
    const uid = needUser(req);
    let at = Number(B.at) || Date.parse(B.at || '') || 0;
    if (!at) fail(422, 'Enter a reminder date/time', 'রিমাইন্ডারের তারিখ/সময় দিন');
    const id = await R.incr('seq:reminder');
    const r = { id, uid: String(uid), ref: String(B.ref || '').replace(/[^A-Z0-9]/gi, ''), at, note: String(B.note || '').slice(0, 300), phone: String(B.phone || '').replace(/[^0-9+]/g, '').slice(0, 15), done: '', created: Date.now() };
    await R.hset('reminder:' + id, r); await R.zadd('user:' + uid + ':reminders', at, id);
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
    if (inv && inv.deleted !== '1' && String(inv.uid) === String(uid)) { checkoutUrl = origin(req) + '/app.html#/invoice/' + inv.ref; if (!phone) phone = String(inv.phone || '').replace(/\D/g, ''); }
    else { const p = await loadPay(rawRef); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি'); checkoutUrl = origin(req) + '/app.html#/c/' + p.ref; if (!phone) phone = String(p.customerPhone || p.sender || '').replace(/\D/g, ''); }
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
    const id = await R.incr('seq:store');
    const st = { id, uid: String(uid), name, businessName: String(B.businessName || '').slice(0, 100), wallets: '{}', smsSenders: '[]', created: Date.now(), deleted: '' };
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
    const id = st ? st.id : await R.incr('seq:store');
    const upd = { id, uid: String(uid), deleted: '', created: (st && st.created) || Date.now() };
    if (B.name !== undefined) upd.name = String(B.name).trim().slice(0, 100);
    if (B.businessName !== undefined) upd.businessName = String(B.businessName).trim().slice(0, 100);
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
  // --- রেফারেল + অ্যাডমিন কুপন রিডিম ---
  if (a0 === 'referral' && m === 'GET') {
    const uid = needUser(req);
    const us = await R.hgetall('user:' + uid) || {};
    const code = await ensureRefCode(uid, us);
    const link = '/app.html#/register?ref=' + code;
    return { body: { code, link, url: origin(req) + link, referrals: Number(us.referralCount || 0), daysEarned: Number(us.referralDaysEarned || 0) } };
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
    await R.hset('admincoupon:' + code, { used: Number(c.used || 0) + 1 });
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
    const trx = String(B.trx || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (!/^[A-Z0-9]{6,20}$/.test(trx)) fail(422, 'Enter a valid Transaction ID', 'সঠিক Transaction ID দিন');
    const snd = String(B.sender || p.sender || '').replace(/\D/g, '');
    if (B.sender && snd.length < 10) fail(422, 'Enter the number you sent the money from correctly', 'যে নম্বর থেকে টাকা পাঠিয়েছেন সেটি সঠিকভাবে দিন');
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
    return { body: { payment: pubPay(p), merchant: { name: us.businessName || us.name || '', businessName: us.businessName || '', logo: us.logo ? '/api/media/' + us.logo : '', brandColor: us.brandColor || '' }, merchantName: us.businessName || us.name || '', site: siteName(g), receiptNo: 'RCPT-' + p.ref } };
  }
  // --- অ্যাডমিন ---
  if (a0 === 'admin') {
    if (a1 === 'login' && m !== 'POST') { const e = new HttpError(405, 'Use POST for admin login', 'অ্যাডমিন লগইনের জন্য POST ব্যবহার করুন'); e.code = 'METHOD_NOT_ALLOWED'; throw e; }
    if (a1 === 'login' && m === 'POST') {
      await throttle(req, 'admin', 10);
      if (!ENV.SESSION_SECRET && ENV.LOCAL_TEST !== '1') fail(503, 'SESSION_SECRET is not set on the server. Set it in Vercel Environment Variables, then redeploy.', 'সার্ভারে SESSION_SECRET সেট করা হয়নি। Vercel Environment Variables-এ বসিয়ে আবার deploy করুন।');
      if (!R.configured() && ENV.LOCAL_TEST !== '1') fail(503, 'Database is not configured: set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL + KV_REST_API_TOKEN) in Vercel, then redeploy.', 'ডাটাবেস সেট করা হয়নি: Vercel-এ UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (অথবা KV_REST_API_URL + KV_REST_API_TOKEN) বসিয়ে আবার deploy করুন।');
      const adminEmail = String(B.email || '').trim().toLowerCase();
      if (adminEmail) {
        const acct = await R.hgetall('adminacct:' + adminEmail);
        if (!acct || !checkPass(String(B.password || B.pass || ''), acct.pass)) { await audit('admin-login-failed', adminEmail); fail(401, 'Wrong admin email or password', 'অ্যাডমিন ইমেইল বা পাসওয়ার্ড ভুল'); }
        const role = acct.role === 'super' ? 'super' : 'support';
        await audit('admin-login', adminEmail + ' ' + role); await pushActivity('admin-login', adminEmail + ' (' + role + ')', '');
        return { body: { token: sign({ a: 1, role, email: adminEmail, name: acct.name || '' }, 4 * 3600), expiresInHours: 4, role, email: adminEmail, name: acct.name || '' } };
      }
      if (!ENV.ADMIN_PASSWORD) fail(503, 'Admin password is not set on the server. Set ADMIN_PASSWORD in Vercel Environment Variables, then redeploy.', 'সার্ভারে অ্যাডমিন পাসওয়ার্ড সেট করা হয়নি। Vercel Environment Variables-এ ADMIN_PASSWORD বসিয়ে আবার deploy করুন।');
      if (!same(B.password || B.pass || '', ENV.ADMIN_PASSWORD)) { await audit('admin-login-failed', ''); fail(401, 'Wrong admin password', 'অ্যাডমিন পাসওয়ার্ড ভুল'); }
      if (ENV.ADMIN_TOTP_SECRET && !totpOk(ENV.ADMIN_TOTP_SECRET, B.totp)) fail(401, 'Wrong or missing 2FA code (6 digits from your authenticator app)', '2FA কোড ভুল বা দেওয়া হয়নি (authenticator app-এর ৬ সংখ্যা দিন)');
      await audit('admin-login', 'super'); await pushActivity('admin-login', 'super', '');
      return { body: { token: sign({ a: 1, role: 'super' }, 4 * 3600), expiresInHours: 4, role: 'super' } };
    }
    if (!['overview', 'act', 'plan', 'user-delete', 'auto', 'test', 'methods', 'method-save', 'method-add', 'method-delete', 'export', 'settings', 'user-detail', 'user-suspend', 'user-trial', 'user-apikey-reset', 'payments', 'contact-status', 'audit', 'export-csv', 'coupons', 'refunds', 'suspicious', 'backup-restore', 'admins', 'activity', 'expiring', 'referrals'].includes(a1)) { const e = new HttpError(404, 'Admin option not found: /api/admin/' + a1, 'অ্যাডমিন অপশন পাওয়া যায়নি: /api/admin/' + a1); e.code = 'ROUTE_NOT_FOUND'; throw e; }
    const adminAuth = needAdmin(req);
    if (adminAuth.role === 'support' && m === 'POST' && !(a1 === 'act' || (a1 === 'refunds' && seg[2] === 'act') || a1 === 'contact-status'))
      fail(403, 'Support admins can view and act on payments/refunds only. This change needs a super admin.', 'সাপোর্ট অ্যাডমিন শুধু দেখতে এবং পেমেন্ট/রিফান্ডে সিদ্ধান্ত নিতে পারবেন। এই পরিবর্তনে সুপার অ্যাডমিন লাগবে।');
    const ms = await methodsAll(); const names = Object.fromEntries(ms.map(x => [x.key, x.name]));
    if (a1 === 'overview' && m === 'GET') {
      await autoMatch();
      const pend = (await R.hgetallMany((await R.smembers('pending')).map(r => 'payment:' + r))).filter(Boolean).sort((a, b) => a.created - b.created);
      const res = (await R.hgetallMany((await R.lrange('results', 0, 14)).map(r => 'payment:' + r))).filter(Boolean);
      const userIds = await R.smembers('users:all');
      const users = (await R.hgetallMany(userIds.map(i => 'user:' + i))).filter(Boolean).map(us => { const ps = planState(us); return { id: us.id, name: us.name, email: us.email, phone: us.phone || '', businessName: us.businessName || '', verified: isVerified(us), suspended: us.suspended === '1', plan: ps.plan, planLabel: ps.label, planActive: ps.active, planExpires: ps.expires, planRequest: us.planRequest || '', created: Number(us.created || 0) }; }).sort((a, b) => b.created - a.created);
      const codes = [];
      for (const us of users) { if (emailVerificationOn() && !us.verified) { const c = await R.get('admincode:' + us.email); if (c) codes.push({ email: us.email, code: c, type: 'verify' }); } const rt = await R.get('adminreset:' + us.email); if (rt) codes.push({ email: us.email, code: rt, type: 'reset' }); }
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
      const devIds = await R.smembers('user:' + uid + ':devices');
      for (const did of devIds) { const d = await R.hgetall('device:' + did); if (d) { if (d.apiKeyHash) await R.del('devkeyhash:' + d.apiKeyHash); if (d.apiKey) await R.del('devkey:' + d.apiKey); await R.del('device:' + did); await R.srem('devices:all', did); } }
      await R.del('email:' + us.email, 'user:' + uid, 'user:' + uid + ':devices', 'user:' + uid + ':payments', 'unmatched:' + uid, 'rot:' + uid, 'admincode:' + us.email, 'adminreset:' + us.email);
      await R.srem('users:all', uid);
      await audit('user-delete', us.email);
      return { body: { ok: true, email: us.email } };
    }
    if (a1 === 'settings' && m === 'GET') { const g = await getGlobal(); return { body: { global: { ...g, banglaQr: g.banglaQr ? '/api/media/' + g.banglaQr : '', prices: planPrices(g) } } }; }
    if (a1 === 'settings' && m === 'POST') {
      const g = await getGlobal(); const upd = {};
      const str = (f, n) => { if (B[f] !== undefined) upd[f] = String(B[f]).trim().slice(0, n); };
      str('siteName', 60); str('supportWhatsapp', 20); str('supportTelegram', 60); str('supportEmail', 100); str('announcement', 300); str('announcementEn', 300);
      str('contentHomeTitle', 200); str('contentHomeTitleBn', 200); str('contentHomeSub', 500); str('contentHomeSubBn', 500); str('contentFaq', 20000); str('contentPricingNote', 500); str('contentPricingNoteBn', 500);
      if (B.content && typeof B.content === 'object') { const cm = { homeTitle: 'contentHomeTitle', homeTitleBn: 'contentHomeTitleBn', homeSub: 'contentHomeSub', homeSubBn: 'contentHomeSubBn', faq: 'contentFaq', pricingNote: 'contentPricingNote', pricingNoteBn: 'contentPricingNoteBn' }; for (const k of Object.keys(cm)) if (B.content[k] !== undefined) upd[cm[k]] = String(B.content[k]).slice(0, k === 'faq' ? 20000 : 500); }
      if (B.referralDays !== undefined) upd.referralDays = String(Math.min(90, Math.max(0, Number(B.referralDays) || 0)));
      if (B.suspiciousAmount !== undefined) { const v = Number(B.suspiciousAmount); if (!isFinite(v) || v < 0) fail(422, 'Suspicious amount is not valid', 'সন্দেহজনক পরিমাণ সঠিক নয়'); upd.suspiciousAmount = String(Math.round(v)); }
      if (upd.supportEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(upd.supportEmail)) fail(422, 'Support email is not valid', 'সাপোর্ট ইমেইল সঠিক নয়');
      if (B.maintenance !== undefined) upd.maintenance = B.maintenance ? '1' : '';
      if (B.registrationOpen !== undefined) upd.registrationOpen = B.registrationOpen ? '1' : '0';
      if (B.trialDays !== undefined) upd.trialDays = String(Math.min(90, Math.max(0, Number(B.trialDays) || 0)));
      for (const [f, k] of [['priceStarter','starter'],['pricePro','pro'],['priceBusiness','business']]) if (B[f] !== undefined) { const v = Number(B[f]); if (!isFinite(v) || v < 0 || v > 100000) fail(422, 'Plan price is not valid', 'প্ল্যানের দাম সঠিক নয়'); upd[f] = String(Math.round(v)); }
      if (B.delBanglaQr && g.banglaQr) { await R.del('media:' + g.banglaQr); upd.banglaQr = ''; }
      if (B.banglaQr) { const id = await saveImage(B.banglaQr); if (g.banglaQr) await R.del('media:' + g.banglaQr); upd.banglaQr = id; }
      await R.hset('global:settings', upd); await audit('global-settings', Object.keys(upd).join(','));
      const g2 = await getGlobal(); return { body: { ok: true, global: { ...g2, banglaQr: g2.banglaQr ? '/api/media/' + g2.banglaQr : '', prices: planPrices(g2) } } };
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
      await R.hset('user:' + us.id, { suspended: susp }); await audit(susp ? 'user-suspend' : 'user-activate', us.email);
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
      for (const [f, n] of [['name', 60], ['number', 80], ['steps', 3000], ['stepsEn', 3000]]) if (B[f] !== undefined) upd[f] = String(B[f]).slice(0, n);
      if (B.mtype !== undefined) upd.mtype = normalizeType(B.mtype);
      if (B.mlabel !== undefined) upd.mlabel = String(B.mlabel).trim().slice(0, 60);
      if (B.stepsCustom !== undefined) upd.stepsCustom = B.stepsCustom ? '1' : '';
      if (B.regenSteps) { const tp = upd.mtype || normalizeType(cur.mtype); upd.steps = defSteps(cur.key, 'bn', tp); upd.stepsEn = defSteps(cur.key, 'en', tp); upd.stepsCustom = ''; }
      if ((upd.mtype || normalizeType(cur.mtype)) === 'Bangla QR') upd.number = upd.number !== undefined ? upd.number : (cur.number || '');
      if (B.enabled !== undefined) upd.enabled = B.enabled ? '1' : '0';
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
    if (a1 === 'referrals' && m === 'GET') {
      const users = (await R.hgetallMany((await R.smembers('users:all')).map(i => 'user:' + i))).filter(Boolean);
      const list = users.filter(us => Number(us.referralCount || 0) > 0)
        .map(us => ({ id: us.id, name: us.name, email: us.email, refCode: us.refCode || '', referrals: Number(us.referralCount || 0), daysEarned: Number(us.referralDaysEarned || 0) }))
        .sort((a, b) => b.referrals - a.referrals);
      return { body: { referrals: list } };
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
    if (a1 === 'backup-restore' && m === 'POST') {
      if (!(B.confirm === true || B.confirm === 'true' || B.confirm === '1')) fail(422, 'Send confirm: true to restore the backup', 'ব্যাকআপ পুনরুদ্ধারে confirm: true পাঠান');
      const data = (B.data && typeof B.data === 'object') ? B.data : null;
      if (!data) fail(422, 'Backup data is missing', 'ব্যাকআপ ডাটা পাওয়া যায়নি');
      const counts = { users: 0, payments: 0, methods: 0, invoices: 0, adminCoupons: 0, global: 0 };
      const skip = new Set(['pass', 'apiKey', 'apiKeyHash', 'verifyHash', 'resetHash']);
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
    if (a1 === 'export' && m === 'GET') {   // ব্যাকআপ: সব ডাটা JSON আকারে
      const users = (await R.hgetallMany((await R.smembers('users:all')).map(i => 'user:' + i))).filter(Boolean).map(({ pass, apiKey, apiKeyHash, verifyHash, resetHash, ...x }) => x);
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
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key, X-Device-Key');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  try {
    const r = await route(req);
    if (r.raw) { res.statusCode = 200; res.setHeader('Content-Type', r.type); if (r.filename) res.setHeader('Content-Disposition', 'attachment; filename="' + r.filename + '"'); res.setHeader('Cache-Control', r.filename ? 'no-store' : 'public, max-age=86400'); return res.end(r.raw); }
    res.statusCode = r.code || 200; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(r.body));
  } catch (e) {
    const code = e.http || 500; if (!e.http) console.error(e);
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
