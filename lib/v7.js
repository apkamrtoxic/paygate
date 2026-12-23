'use strict';
/* Kryo Pay v7 backend module.
   Factory: module.exports = function (C) -> { handle(seg, m, B, req, q),
                                               onPaid(p), onVerifying(p), processDaily(opts?) }
   C = { R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit,
         pushNotif, pushActivity, pubPay, createPayment, finalize, sendTelegram,
         origin, FRONTEND_BASE, sha, online, deviceByKey, VERSION }
   Optional test hooks (parent does not need to pass them): C.fetch.

   Routes (seg[0] decides the area):
     Merchant (needUser):
       GET  /api/v7/overview            telegram/report/smsSync/leaderboard/rewards/offers/fraud/guide
       GET  /api/v7/sms-sync            same smsSync block as overview
       POST /api/v7/sms-test            records a test request + instructions (server cannot SMS the phone)
       POST /api/v7/telegram/setup      setWebhook with per-user secret_token (stored user.v7tgSecret)
       POST /api/v7/telegram/test       test message with harmless test-only buttons
       POST /api/v7/report/settings     {enabled, hour (0-23 Asia/Dhaka), channel telegram|whatsapp}
       POST /api/v7/report/send-now     {sent, whatsappLink, text}
       POST /api/v7/fraud/check         text/metadata risk score (NOT OCR, NOT image forensics)
       POST /api/v7/countdown           {amount, note, minutes, discountPct} -> payment + v7offer:<ref>
       GET  /api/v7/leaderboard         this Dhaka month paid volume, top 10 + myRank
       POST /api/v7/reward/claim        monthly top-3 points 1000/500/250, once per month, points only
     Public:
       POST /api/v7-public/telegram/<uid>   Telegram webhook (secret header verified)
       GET  /api/v7-public/offer/<ref>      countdown offer for checkout countdown display
       GET  /api/v7-public/status           public status page data
     Admin (needAdmin):
       GET  /api/v7-admin/map           today's paid volume by merchant division

   Honesty rules kept in responses:
     - WhatsApp is a wa.me link the merchant taps to send. There is no WhatsApp
       API auto-send anywhere in this module (whatsappAutoSent:false).
     - Fraud check reads pasted text + file metadata only. It does not OCR a
       screenshot and cannot prove an image was edited.
     - Reward points are points only (no cash value promised).
     - Leaderboard/map are computed from stored payments (capped scans, see
       scanNote); division falls back to Dhaka and is labelled as fallback
       until merchants set user.division.
     - Telegram bot token is read from the user record, used only in the Bot
       API URL, and never returned, logged or put in an error message.

   Storage:
     user fields: v7tgSecret, v7tgWebhookAt, v7tgWebhookUrl,
       v7reportEnabled/Hour/Channel/LastSent, v7points, v7rewardClaimedMonth,
       v7smsTestAt, v7smsTestRequestedAt
     v7:report-users        set of uids with daily report enabled (cron scan)
     v7fraud:<uid>          list of fraud checks (JSON, newest first, no raw text)
     v7offer:<ref>          hash, countdown offer; user:<uid>:v7offers zset
     payment fields: v7WhatsappLink, v7InvoiceAt, v7PaidNotifiedAt, v7tgVerifyingAt */
const crypto = require('crypto');

module.exports = function (C) {
  C = C || {};
  const R = C.R;
  if (!R || typeof R.cmd !== 'function') throw new Error('v7: C.R with cmd() is required');
  const fail = C.fail || ((c, en, bn) => { const e = new Error(en); e.http = c; e.bn = bn || en; throw e; });
  const parseJ = C.parseJ || ((v, d) => { try { const x = JSON.parse(v || ''); return x == null ? d : x; } catch { return d; } });
  const money = C.money || (v => Math.round(Number(v) * 100) / 100);
  const rand = C.rand || (n => crypto.randomBytes(n).toString('hex'));
  const getGlobal = C.getGlobal || (async () => ({}));
  const needUser = C.needUser || (() => fail(401, 'Please log in', 'লগইন করুন'));
  const needAdmin = C.needAdmin || (() => fail(401, 'Admin login required', 'অ্যাডমিন লগইন লাগবে'));
  const audit = C.audit || (async () => {});
  const pushNotif = C.pushNotif || (async () => {});
  const pushActivity = C.pushActivity || (async () => {});
  const sha = C.sha || (v => crypto.createHash('sha256').update(String(v)).digest('hex'));
  const createPayment = C.createPayment || null;
  const finalize = C.finalize || null;
  const sendTelegramCtx = C.sendTelegram || null;
  const fetchFn = C.fetch || (typeof fetch === 'function' ? fetch : null);
  const startedAt = Date.now();

  const num = (v, d) => { const n = Number(String(v == null ? '' : v).replace(/[, ]/g, '')); return isFinite(n) ? n : (d || 0); };
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
  const clampInt = (v, lo, hi, dflt) => { if (v === undefined || v === null || v === '') return dflt; const n = Math.floor(Number(v)); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
  async function safe(fn, dflt) { try { const v = await fn(); return v == null ? dflt : v; } catch { return dflt; } }
  const version = () => { try { const v = typeof C.VERSION === 'function' ? C.VERSION() : C.VERSION; if (v) return String(v); } catch {} return 'v8'; };
  function frontBase() {
    try { const v = typeof C.FRONTEND_BASE === 'function' ? C.FRONTEND_BASE() : C.FRONTEND_BASE; if (v) return String(v).replace(/\/$/, ''); } catch {}
    return 'https://kryopay.kesug.com';
  }
  /* Webhook must reach THIS api, not the frontend. Core origin() returns the
     frontend base for non-localhost hosts, so prefer the request Host (the
     backend domain the merchant's browser actually called) when present. */
  function apiBase(req) {
    const host = str(req && req.headers && req.headers.host, 200);
    if (host && /^[A-Za-z0-9.\-]+(:\d+)?$/.test(host)) {
      return (/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ? 'http://' : 'https://') + host;
    }
    try { const v = C.origin && C.origin(req); if (v) return String(v).replace(/\/$/, ''); } catch {}
    return frontBase();
  }
  const bdPhone = v => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('880')) return d; if (d.startsWith('0')) return '88' + d; if (d.length === 10 && d.startsWith('1')) return '880' + d; return d; };
  const isBdMobile = v => /^8801[3-9]\d{8}$/.test(bdPhone(v));
  /* Device lastSeen is stored in seconds by core; heartbeat fields may be ms. */
  const tsMs = v => { const n = num(v); if (!n) return 0; return n > 1e12 ? n : (n > 1e9 ? n * 1000 : n); };
  const isOnline = d => {
    try { if (C.online) return !!C.online(d); } catch {}
    const ls = tsMs(d && d.lastSeen);
    return !!ls && (Date.now() - ls) < 600000;
  };

  /* ---------- Asia/Dhaka time (UTC+6, no DST) ---------- */
  function dhakaParts(ts) {
    const t = ts || Date.now();
    try {
      const parts = {};
      for (const p of new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t))) parts[p.type] = p.value;
      const date = parts.year + '-' + parts.month + '-' + parts.day;
      return { date, month: parts.year + '-' + parts.month, hour: Number(parts.hour) % 24, minute: Number(parts.minute) || 0 };
    } catch {
      const d = new Date(t + 6 * 3600000);
      const p2 = n => String(n).padStart(2, '0');
      return { date: d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()), month: d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
    }
  }
  const dhakaDayStart = ts => Date.parse(dhakaParts(ts).date + 'T00:00:00+06:00');
  const dhakaMonthStart = ts => Date.parse(dhakaParts(ts).month + '-01T00:00:00+06:00');

  async function loadUser(uid) { return (await safe(() => R.hgetall('user:' + uid), null)) || null; }
  async function userPayments(uid, cap) {
    const refs = await safe(() => R.zrevrange('user:' + uid + ':payments', 0, (cap || 1000) - 1), []) || [];
    if (!refs.length) return [];
    return (await safe(() => R.hgetallMany(refs.map(r => 'payment:' + r)), []) || []).filter(Boolean);
  }
  const paidAtOf = p => num(p.paidAt) || num(p.created);

  /* ================= Telegram ================= */
  const tgBase = () => String(process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/$/, '');
  function tgCleanError(user, msg) {
    let s = str(msg, 200);
    if (user && user.telegramBotToken) s = s.split(String(user.telegramBotToken)).join('[redacted]');
    return s;
  }
  async function tgCall(user, method, payload) {
    if (!user || !user.telegramBotToken) return { ok: false, skipped: true, error: 'Telegram bot token is not set', errorBn: 'Telegram bot token বসানো হয়নি' };
    if (!fetchFn) return { ok: false, error: 'fetch is not available on this server', errorBn: 'সার্ভারে fetch নেই' };
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), 5000) : null;
    try {
      const r = await fetchFn(tgBase() + '/bot' + user.telegramBotToken + '/' + method, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {}), ...(ac ? { signal: ac.signal } : {}),
      });
      let j = {}; try { j = await r.json(); } catch {}
      const ok = !!(r.ok && j.ok !== false);
      return { ok, status: r.status, result: j.result, error: ok ? '' : tgCleanError(user, j.description || ('Telegram HTTP ' + r.status)) };
    } catch (e) {
      return { ok: false, error: tgCleanError(user, 'Could not reach Telegram: ' + ((e && e.message) || e)), errorBn: 'Telegram-এ পৌঁছানো যায়নি' };
    } finally { if (timer) clearTimeout(timer); }
  }
  /* Plain text goes through core sendTelegram when available (it honours the
     merchant telegramNotify preference). Buttons / explicit chat need the
     direct Bot API call above. */
  async function tgText(uid, user, text, extra) {
    extra = extra || {};
    if (!extra.replyMarkup && !extra.chatId && sendTelegramCtx) {
      try { const r = await sendTelegramCtx(uid, text); return r && typeof r === 'object' ? r : { ok: !!r }; }
      catch (e) { return { ok: false, error: tgCleanError(user, (e && e.message) || e) }; }
    }
    const chatId = extra.chatId || (user && user.telegramChatId);
    if (!chatId) return { ok: false, skipped: true, error: 'Telegram chat ID is not set', errorBn: 'Telegram chat ID বসানো হয়নি' };
    if (user && user.telegramNotify === '0' && !extra.force) return { ok: false, skipped: true, error: 'Telegram notifications are off in Settings', errorBn: 'সেটিংসে Telegram নোটিফিকেশন বন্ধ আছে' };
    const payload = { chat_id: chatId, text: String(text).slice(0, 3500) };
    if (extra.replyMarkup) payload.reply_markup = extra.replyMarkup;
    return tgCall(user, 'sendMessage', payload);
  }
  const approveKeyboard = ref => ({
    inline_keyboard: [[
      { text: 'Approve (paid)', callback_data: 'approve:' + ref },
      { text: 'Reject (failed)', callback_data: 'reject:' + ref },
    ]],
  });
  function telegramState(user) {
    const hasToken = !!(user && user.telegramBotToken);
    const chatId = (user && user.telegramChatId) || '';
    return {
      configured: !!(hasToken && chatId),
      hasBotToken: hasToken,
      botTokenMasked: hasToken ? ('....' + String(user.telegramBotToken).slice(-4)) : '',
      chatId,
      notify: !user || user.telegramNotify !== '0',
      webhookSet: !!(user && user.v7tgSecret),
      webhookUrl: (user && user.v7tgWebhookUrl) || '',
      webhookSetAt: num(user && user.v7tgWebhookAt),
      approveButtons: !!(user && user.v7tgSecret && hasToken && chatId),
      note: 'Approve/Reject buttons work after Setup webhook. Buttons only act on your own payments.',
      noteBn: 'Setup webhook করার পর Approve/Reject বাটন কাজ করবে। বাটন শুধু আপনার নিজের পেমেন্টেই কাজ করে।',
    };
  }

  /* ================= SMS sync ================= */
  async function smsSync(uid, user) {
    const devIds = await safe(() => R.smembers('user:' + uid + ':devices'), []) || [];
    const devs = devIds.length ? (await safe(() => R.hgetallMany(devIds.map(i => 'device:' + i)), []) || []).filter(Boolean) : [];
    const smsIds = await safe(() => R.lrange('user:' + uid + ':received', 0, 99), []) || [];
    const recs = smsIds.length ? (await safe(() => R.hgetallMany(smsIds.map(i => 'received:' + i)), []) || []).filter(Boolean) : [];
    const lastByDevice = {};
    for (const r of recs) {
      const at = num(r.created);
      if (r.deviceId && at > (lastByDevice[r.deviceId] || 0)) lastByDevice[r.deviceId] = at;
    }
    const devices = devs.map(d => ({
      id: d.id, name: d.name || '',
      online: isOnline(d),
      lastSeen: tsMs(d.lastSeen),
      smsPaused: d.smsPaused === '1',
      appVersion: d.appVersion || '',
      lastSmsAt: Math.max(tsMs(d.lastSmsAt), lastByDevice[d.id] || 0),
      lastError: str(d.lastError, 200),
      lastTestAt: num(d.lastTestAt),
      created: num(d.created),
    })).sort((a, b) => b.lastSeen - a.lastSeen);
    const lastSmsAt = Math.max(0, ...devices.map(d => d.lastSmsAt), ...(recs.length ? [num(recs[0].created)] : []));
    return {
      devices,
      deviceCount: devices.length,
      onlineCount: devices.filter(d => d.online).length,
      paired: devices.length > 0,
      lastSmsAt,
      serverVersion: version(),
      testRequestedAt: num(user && user.v7smsTestRequestedAt),
      lastTestAt: num(user && user.v7smsTestAt),
      note: devices.length
        ? 'Online means the app was seen in the last 10 minutes. Paused devices do not forward SMS.'
        : 'No phone paired yet. Pair the SMS app from Dashboard > Devices, then send a test.',
      noteBn: devices.length
        ? 'Online মানে গত ১০ মিনিটে অ্যাপটি দেখা গেছে। Paused ডিভাইস SMS পাঠায় না।'
        : 'এখনো কোনো ফোন pair করা হয়নি। Dashboard > Devices থেকে SMS অ্যাপ pair করে টেস্ট পাঠান।',
    };
  }

  /* ================= leaderboard / rewards ================= */
  const REWARD_POINTS = [1000, 500, 250];
  const maskName = name => {
    const s = str(name, 80);
    if (s.length <= 3) return s ? s[0] + '***' : 'Merchant';
    return s.slice(0, Math.ceil(s.length / 2)) + '***';
  };
  async function leaderboard(uid, now) {
    now = now || Date.now();
    const monthStart = dhakaMonthStart(now);
    const month = dhakaParts(now).month;
    const ids = (await safe(() => R.smembers('users:all'), []) || []).slice(0, 1000);
    const users = ids.length ? (await safe(() => R.hgetallMany(ids.map(i => 'user:' + i)), []) || []).filter(Boolean) : [];
    const rows = [];
    for (const u of users) {
      if (u.deleted === '1' || u.suspended === '1') continue;
      const pays = await userPayments(u.id, 1000);
      let volume = 0, count = 0;
      for (const p of pays) {
        if (p.status === 'paid' && paidAtOf(p) >= monthStart) { volume += num(p.amount); count++; }
      }
      if (volume > 0 || String(u.id) === String(uid)) {
        rows.push({
          uid: String(u.id),
          businessName: u.businessName || u.name || 'Merchant',
          businessNameMasked: maskName(u.businessName || u.name || 'Merchant'),
          volume: money(volume), count, isMe: String(u.id) === String(uid),
        });
      }
    }
    rows.sort((a, b) => b.volume - a.volume || b.count - a.count);
    rows.forEach((r, i) => { r.rank = i + 1; });
    const mine = rows.find(r => r.isMe) || null;
    const top = rows.slice(0, 10).map(r => ({
      rank: r.rank, businessName: r.businessName, businessNameMasked: r.businessNameMasked,
      volume: r.volume, count: r.count, isMe: r.isMe,
      rewardPoints: r.rank <= 3 ? REWARD_POINTS[r.rank - 1] : 0,
    }));
    return {
      month, top, leaderboard: top,
      myRank: mine ? mine.rank : 0,
      myVolume: mine ? mine.volume : 0,
      myCount: mine ? mine.count : 0,
      totalMerchants: rows.length,
      rewardPointsByRank: REWARD_POINTS.slice(),
      scanNote: 'Computed from stored paid payments this Dhaka month (up to 1000 merchants, latest 1000 payments each).',
      scanNoteBn: 'এই ঢাকা মাসের সংরক্ষিত paid পেমেন্ট থেকে হিসাব (সর্বোচ্চ ১০০০ মার্চেন্ট, প্রত্যেকের শেষ ১০০০ পেমেন্ট)।',
    };
  }
  function rewardState(user, board) {
    const month = dhakaParts(Date.now()).month;
    const claimed = !!(user && user.v7rewardClaimedMonth === month);
    const rank = board ? board.myRank : 0;
    return {
      points: num(user && user.v7points),
      month,
      claimedThisMonth: claimed,
      myRank: rank,
      eligible: !claimed && rank >= 1 && rank <= 3 && (board ? board.myVolume : 0) > 0,
      claimablePoints: (!claimed && rank >= 1 && rank <= 3) ? REWARD_POINTS[rank - 1] : 0,
      pointsByRank: REWARD_POINTS.slice(),
      note: 'Points only, no cash. Claim uses the current month standings and can be claimed once per month.',
      noteBn: 'শুধু পয়েন্ট, টাকা নয়। Claim বর্তমান মাসের অবস্থান অনুযায়ী, মাসে একবার।',
    };
  }

  /* ================= countdown offers ================= */
  function pubOffer(o, pay) {
    if (!o) return null;
    const expiresAt = num(o.expiresAt);
    return {
      ref: o.ref,
      amount: money(o.amount),
      originalAmount: money(o.amount),
      payAmount: money(o.payAmount),
      discountPct: num(o.discountPct),
      discountAmount: money(o.discountAmount),
      note: o.note || '',
      minutes: num(o.minutes),
      created: num(o.created),
      expiresAt,
      expired: Date.now() > expiresAt,
      remainingMs: Math.max(0, expiresAt - Date.now()),
      paymentStatus: pay ? (pay.status || '') : '',
      checkoutUrl: frontBase() + '/app.html#/c/' + o.ref,
    };
  }
  async function myOffers(uid) {
    const refs = await safe(() => R.zrevrange('user:' + uid + ':v7offers', 0, 19), []) || [];
    if (!refs.length) return [];
    const offers = (await safe(() => R.hgetallMany(refs.map(r => 'v7offer:' + r)), []) || []).filter(Boolean);
    const pays = (await safe(() => R.hgetallMany(refs.map(r => 'payment:' + r)), []) || []);
    const byRef = {};
    pays.forEach(p => { if (p) byRef[p.ref] = p; });
    return offers.map(o => pubOffer(o, byRef[o.ref]));
  }

  /* ================= fraud check ================= */
  const OFFICIAL_SENDERS = ['bkash', 'nagad', 'rocket', 'dbbl', 'dbblrocket', 'upay', 'tap', 'trustaxiatapay', 'okwallet', 'ipay', 'surecash', 'mcash', 'mycash', 'cellfin', 'tallypay', '16247', '16167', '16216'];
  const normSenderKey = v => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  function merchantSenderKeys(user) {
    const keys = new Set(OFFICIAL_SENDERS);
    const add = x => {
      if (!x) return;
      if (typeof x === 'object') { if (x.name) keys.add(normSenderKey(x.name)); if (x.number) keys.add(String(x.number).replace(/\D/g, '')); }
      else { keys.add(normSenderKey(x)); const d = String(x).replace(/\D/g, ''); if (d) keys.add(d); }
    };
    const list = parseJ(user && user.smsSenders, null) || parseJ(user && user.smsNumbers, []);
    if (Array.isArray(list)) list.forEach(add);
    return keys;
  }
  function parseFraudText(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    const out = { amount: null, trx: '', hasBalance: false, hasRef: false, hasReceived: false, date: 0 };
    let m = t.match(/(?:Tk\.?|BDT|৳)\s*([\d,]+(?:\.\d+)?)/iu) || t.match(/([\d,]+\.\d{2})\b/);
    if (m) out.amount = parseFloat(m[1].replace(/,/g, ''));
    m = t.match(/(?:Trx\s*ID|Txn\s*ID|TrxId|TxnId|Transaction\s*ID|Ref(?:erence)?\s*(?:No|ID)?)\s*[:\-]?\s*([A-Z0-9]{6,20})/i);
    if (m) out.trx = m[1].toUpperCase();
    out.hasBalance = /balance|\bBal\b|ব্যালেন্স/iu.test(t);
    out.hasRef = /trx|txn|transaction|reference|\bref\b/iu.test(t);
    out.hasReceived = /receiv|cash\s*-?\s*in|credited|payment\s+received|পেয়েছেন|জমা/iu.test(t);
    m = t.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/) || t.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
    if (m) {
      let y, mo, d;
      if (m[1].length === 4) { y = +m[1]; mo = +m[2]; d = +m[3]; }
      else { d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000; }
      const ts = Date.UTC(y, mo - 1, d);
      if (isFinite(ts)) out.date = ts;
    } else {
      m = t.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})\b/i);
      if (m) {
        const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
        out.date = Date.UTC(+m[3], months[m[2].slice(0, 3).toLowerCase()], +m[1]);
      }
    }
    return out;
  }
  async function fraudCheck(uid, user, B) {
    const text = str(B.text || B.sms || B.message, 4000);
    const sender = str(B.sender || B.from, 60);
    const amount = B.amount === undefined || B.amount === '' ? null : money(num(B.amount, NaN));
    const trx = str(B.trx || B.trxId || B.txnId, 40).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const fileName = str(B.fileName || B.filename, 200);
    const fileSize = num(B.fileSize || B.filesize);
    if (!text && !sender && !trx && amount === null && !fileName) {
      fail(422, 'Paste the SMS/screenshot text, or give sender, amount and TrxID', 'SMS/স্ক্রিনশটের লেখা দিন, অথবা sender, amount ও TrxID দিন');
    }
    const parsed = parseFraudText(text);
    const reasons = [];
    const add = (code, points, en, bn) => reasons.push({ code, points, en, bn });

    /* sender */
    if (!sender) add('sender-missing', 15, 'Sender not given. Official MFS SMS comes from a masking name (bKash, Nagad, Rocket...) or short code, never a personal number.', 'Sender দেওয়া হয়নি। অফিসিয়াল MFS SMS আসে masking নাম (bKash, Nagad, Rocket...) বা short code থেকে, ব্যক্তিগত নম্বর থেকে নয়।');
    else if (/^(\+?880)?01[3-9]\d{8}$/.test(sender.replace(/[\s\-]/g, ''))) add('sender-personal-number', 30, 'Sender is a personal mobile number. Official MFS confirmation SMS does not come from a personal number.', 'Sender ব্যক্তিগত মোবাইল নম্বর। অফিসিয়াল MFS নিশ্চিতকরণ SMS ব্যক্তিগত নম্বর থেকে আসে না।');
    else {
      const keys = merchantSenderKeys(user);
      const key = normSenderKey(sender);
      const digits = sender.replace(/\D/g, '');
      if (!keys.has(key) && !(digits && keys.has(digits))) {
        add('sender-not-official', 25, 'Sender "' + sender + '" is not in the known official list or your saved SMS sender list.', 'Sender "' + sender + '" পরিচিত অফিসিয়াল তালিকা বা আপনার সংরক্ষিত SMS sender তালিকায় নেই।');
      }
    }
    /* trx */
    const effTrx = trx || parsed.trx;
    if (!effTrx) add('trx-missing', 15, 'No TrxID found. Ask for the TrxID and match it with your SMS/device record.', 'কোনো TrxID পাওয়া যায়নি। TrxID চেয়ে আপনার SMS/device রেকর্ডের সাথে মেলান।');
    else {
      if (!/^[A-Z0-9]{6,20}$/.test(effTrx)) add('trx-format', 20, 'TrxID format looks wrong (expected 6-20 letters/digits, usually 8-12).', 'TrxID-এর ফরম্যাট ঠিক মনে হচ্ছে না (৬-২০ অক্ষর/সংখ্যা, সাধারণত ৮-১২)।');
      else if (effTrx.length < 8 || effTrx.length > 12) add('trx-length', 8, 'TrxID length is unusual for bKash/Nagad/Rocket (usually 8-12 characters).', 'bKash/Nagad/Rocket-এর জন্য TrxID-এর দৈর্ঘ্য অস্বাভাবিক (সাধারণত ৮-১২ অক্ষর)।');
      if (/^(.)\1+$/.test(effTrx) || '0123456789ABCDEFGHIJ'.includes(effTrx) || 'ABCDEFGHIJKLMNOP'.includes(effTrx)) {
        add('trx-pattern', 15, 'TrxID looks made up (repeated or sequential characters).', 'TrxID বানানো মনে হচ্ছে (একই বা ধারাবাহিক অক্ষর)।');
      }
      if (trx && parsed.trx && trx !== parsed.trx) add('trx-mismatch-text', 25, 'TrxID you entered does not match the TrxID inside the text.', 'আপনার দেওয়া TrxID লেখার ভেতরের TrxID-এর সাথে মেলেনি।');
    }
    /* amount */
    if (text && parsed.amount === null) add('amount-not-in-text', 10, 'No amount (Tk/BDT) found in the text.', 'লেখায় কোনো পরিমাণ (Tk/BDT) পাওয়া যায়নি।');
    if (amount !== null && isFinite(amount) && parsed.amount !== null && Math.abs(amount - parsed.amount) >= 0.01) {
      add('amount-mismatch', 30, 'Amount mismatch: you entered Tk ' + amount + ' but the text says Tk ' + parsed.amount + '.', 'পরিমাণ মেলেনি: আপনি দিয়েছেন Tk ' + amount + ' কিন্তু লেখায় আছে Tk ' + parsed.amount + '।');
    }
    /* duplicate trx already seen */
    if (effTrx) {
      let dup = '';
      if (await safe(() => R.get('rtrx:' + uid + ':' + effTrx), null)) dup = 'sms';
      if (!dup) {
        const pays = await userPayments(uid, 500);
        if (pays.some(p => String(p.trx || '').toUpperCase() === effTrx)) dup = 'payment';
      }
      if (!dup) {
        const ids = await safe(() => R.lrange('user:' + uid + ':received', 0, 199), []) || [];
        const recs = ids.length ? (await safe(() => R.hgetallMany(ids.map(i => 'received:' + i)), []) || []).filter(Boolean) : [];
        if (recs.some(r => String(r.trx || '').toUpperCase() === effTrx)) dup = 'sms';
      }
      if (dup) add('trx-duplicate', 40, 'This TrxID was already seen in your ' + (dup === 'sms' ? 'received SMS records' : 'payments') + '. Do not accept the same TrxID twice.', 'এই TrxID আপনার ' + (dup === 'sms' ? 'received SMS রেকর্ডে' : 'পেমেন্টে') + ' আগেই দেখা গেছে। একই TrxID দুইবার গ্রহণ করবেন না।');
    }
    /* text completeness */
    if (!text) add('no-text', 20, 'No SMS/screenshot text given, so only metadata was checked.', 'SMS/স্ক্রিনশটের লেখা দেওয়া হয়নি, তাই শুধু metadata যাচাই হয়েছে।');
    else {
      if (text.length < 20) add('text-too-short', 10, 'Text is very short for an official confirmation SMS.', 'অফিসিয়াল নিশ্চিতকরণ SMS-এর জন্য লেখাটি খুব ছোট।');
      if (!parsed.hasReceived) add('no-received-keyword', 15, 'No received/cash-in/credited wording found in the text.', 'লেখায় received/cash-in/credited জাতীয় কথা পাওয়া যায়নি।');
      if (!parsed.hasBalance) add('no-balance-keyword', 10, 'No balance line found. Official MFS SMS normally shows the new balance.', 'Balance লাইন পাওয়া যায়নি। অফিসিয়াল MFS SMS-এ সাধারণত নতুন balance থাকে।');
      if (!parsed.hasRef) add('no-ref-keyword', 10, 'No TrxID/reference wording found in the text.', 'লেখায় TrxID/reference জাতীয় কথা পাওয়া যায়নি।');
      if (parsed.date && parsed.date > Date.now() + 86400000) add('future-date', 25, 'The date in the text is in the future.', 'লেখার তারিখ ভবিষ্যতের।');
      else if (parsed.date && parsed.date < Date.now() - 30 * 86400000) add('old-date', 10, 'The date in the text is more than 30 days old.', 'লেখার তারিখ ৩০ দিনের বেশি পুরনো।');
    }
    /* file metadata hints (weak signals only) */
    if (fileName) {
      const fn = fileName.toLowerCase();
      if (/(edit|photoshop|picsart|canva|snapseed|inshot|capcut)/.test(fn)) add('file-edit-hint', 20, 'File name hints the image passed through an editor app (' + fileName + ').', 'ফাইলের নাম দেখে মনে হচ্ছে ছবিটি editor অ্যাপ ঘুরে এসেছে (' + fileName + ')।');
      if (/img-\d{8}-wa\d+/i.test(fileName) || /whatsapp/.test(fn)) add('file-whatsapp-forward', 10, 'File name looks like a WhatsApp-forwarded image (recompressed, original sender unknown).', 'ফাইলের নাম WhatsApp-forward করা ছবির মতো (recompressed, আসল প্রেরক অজানা)।');
      else if (/\.png$/i.test(fileName)) add('file-png', 5, 'PNG screenshot: easy to edit and re-export. Weak hint only, not proof.', 'PNG স্ক্রিনশট: edit করে আবার export করা সহজ। এটি দুর্বল ইঙ্গিত মাত্র, প্রমাণ নয়।');
      if (fileSize > 0 && fileSize < 20000) add('file-very-small', 10, 'File is very small (' + fileSize + ' bytes) for a real screenshot.', 'আসল স্ক্রিনশটের তুলনায় ফাইলটি খুব ছোট (' + fileSize + ' bytes)।');
    }

    const score = Math.min(100, reasons.reduce((s, r) => s + r.points, 0));
    const level = score >= 60 ? 'high' : (score >= 30 ? 'medium' : 'low');
    const check = {
      id: 'fc_' + rand(5), at: Date.now(), score, trustScore: 100 - score, level,
      sender, amount: amount === null ? (parsed.amount || 0) : amount,
      parsedAmount: parsed.amount || 0, trx: effTrx, fileName, fileSize,
      reasons, reasonCodes: reasons.map(r => r.code),
      textLength: text.length, textHash: text ? sha(text) : '',
      verdict: level === 'high' ? 'Do not accept yet. Verify in the MFS app / your SMS device first.'
        : level === 'medium' ? 'Be careful. Match TrxID and amount with your SMS/device record before accepting.'
        : 'No strong risk signals in the text/metadata. Still match the TrxID before accepting.',
      verdictBn: level === 'high' ? 'এখনই গ্রহণ করবেন না। আগে MFS অ্যাপ / আপনার SMS device-এ যাচাই করুন।'
        : level === 'medium' ? 'সতর্ক থাকুন। গ্রহণের আগে TrxID ও পরিমাণ আপনার SMS/device রেকর্ডের সাথে মেলান।'
        : 'লেখা/metadata-তে শক্ত ঝুঁকির ইঙ্গিত নেই। তবু গ্রহণের আগে TrxID মিলিয়ে নিন।',
      note: 'Text and file-metadata analysis only. This is not OCR and cannot prove a screenshot was edited. The deciding check is your MFS app balance/history and the SMS your paired device received.',
      noteBn: 'শুধু লেখা ও ফাইল metadata বিশ্লেষণ। এটি OCR নয় এবং স্ক্রিনশট edit করা প্রমাণ করতে পারে না। চূড়ান্ত যাচাই হলো আপনার MFS অ্যাপের balance/history এবং pair করা device-এ আসা SMS।',
    };
    await safe(async () => { await R.lpush('v7fraud:' + uid, JSON.stringify(check)); await R.ltrim('v7fraud:' + uid, 0, 49); }, null);
    return check;
  }
  async function fraudRecent(uid) {
    const rows = await safe(() => R.lrange('v7fraud:' + uid, 0, 9), []) || [];
    return rows.map(x => parseJ(x, null)).filter(Boolean).map(c => ({
      id: c.id, at: c.at, score: c.score, trustScore: c.trustScore, level: c.level,
      sender: c.sender || '', amount: c.amount || 0, trx: c.trx || '', fileName: c.fileName || '',
      reasonCodes: c.reasonCodes || [], verdict: c.verdict || '', verdictBn: c.verdictBn || '',
    }));
  }

  /* ================= daily report ================= */
  function reportSettings(user) {
    return {
      enabled: !!(user && user.v7reportEnabled === '1'),
      hour: clampInt(user && user.v7reportHour, 0, 23, 21),
      channel: user && user.v7reportChannel === 'whatsapp' ? 'whatsapp' : 'telegram',
      timezone: 'Asia/Dhaka',
      lastSentDate: (user && user.v7reportLastSent) || '',
      note: 'Telegram reports send automatically at the chosen Dhaka hour when cron runs. WhatsApp has no auto-send here: you get a notification with a wa.me link to tap.',
      noteBn: 'Telegram রিপোর্ট বাছাই করা ঢাকা সময়ে cron চললে অটোমেটিক যাবে। WhatsApp-এ এখানে auto-send নেই: wa.me link সহ নোটিফিকেশন পাবেন, tap করে পাঠাতে হবে।',
    };
  }
  async function buildReport(uid, user, now) {
    now = now || Date.now();
    const dayStart = dhakaDayStart(now);
    const monthStart = dhakaMonthStart(now);
    const pays = await userPayments(uid, 1000);
    const todayPaid = pays.filter(p => p.status === 'paid' && paidAtOf(p) >= dayStart);
    const monthPaid = pays.filter(p => p.status === 'paid' && paidAtOf(p) >= monthStart);
    const verifying = pays.filter(p => p.status === 'verifying');
    const byMethod = {};
    for (const p of todayPaid) {
      const k = p.method || 'unknown';
      byMethod[k] = byMethod[k] || { method: k, count: 0, amount: 0 };
      byMethod[k].count++; byMethod[k].amount += num(p.amount);
    }
    const methods = Object.values(byMethod).map(x => ({ ...x, amount: money(x.amount) })).sort((a, b) => b.amount - a.amount);
    const data = {
      date: dhakaParts(now).date,
      todayPaidCount: todayPaid.length,
      todayPaidAmount: money(todayPaid.reduce((s, p) => s + num(p.amount), 0)),
      verifyingCount: verifying.length,
      verifyingAmount: money(verifying.reduce((s, p) => s + num(p.payAmount || p.amount), 0)),
      topMethod: methods.length ? methods[0].method : '',
      methods,
      monthPaidCount: monthPaid.length,
      monthPaidAmount: money(monthPaid.reduce((s, p) => s + num(p.amount), 0)),
    };
    const biz = (user && (user.businessName || user.name)) || 'Kryo Pay';
    const text = [
      'Daily report - ' + biz + ' (' + data.date + ', Asia/Dhaka)',
      'Paid today: ' + data.todayPaidCount + ' payment(s), Tk ' + data.todayPaidAmount,
      'Waiting verification: ' + data.verifyingCount + ' (Tk ' + data.verifyingAmount + ')',
      'Top method today: ' + (data.topMethod || 'none yet'),
      'This month: ' + data.monthPaidCount + ' paid, Tk ' + data.monthPaidAmount,
    ].join('\n');
    return { data, text };
  }
  function reportWhatsappLink(user, text) {
    const phone = bdPhone((user && (user.phone || user.supportWhatsapp)) || '');
    if (phone.length >= 11) return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text);
    return 'https://api.whatsapp.com/send?text=' + encodeURIComponent(text);
  }
  async function sendReport(uid, user, channel, now) {
    const { data, text } = await buildReport(uid, user, now);
    const whatsappLink = reportWhatsappLink(user, text);
    let sent = false, telegram = null, reason = '';
    if (channel === 'whatsapp') {
      await safe(() => pushNotif(uid, 'v7-report', 'Daily report ready (WhatsApp link)', 'দৈনিক রিপোর্ট তৈরি (WhatsApp link)', text + '\nSend on WhatsApp: ' + whatsappLink), null);
      sent = true; reason = 'whatsapp-link-notification';
    } else {
      telegram = await tgText(uid, user, text);
      sent = !!(telegram && telegram.ok);
      if (!sent) reason = (telegram && (telegram.error || (telegram.skipped ? 'telegram-not-configured-or-off' : ''))) || 'telegram-send-failed';
    }
    return { sent, channel, text, whatsappLink, whatsappAutoSent: false, report: data, telegram, reason };
  }
  async function processDaily(opts) {
    const now = typeof opts === 'number' ? opts : (opts && num(opts.now) ? num(opts.now) : Date.now());
    const dh = dhakaParts(now);
    let ids = await safe(() => R.smembers('v7:report-users'), []) || [];
    if (!ids.length) {
      /* One-time backfill if settings exist but the index set is empty. */
      const all = (await safe(() => R.smembers('users:all'), []) || []).slice(0, 1000);
      const users = all.length ? (await safe(() => R.hgetallMany(all.map(i => 'user:' + i)), []) || []).filter(Boolean) : [];
      for (const u of users) {
        if (u.v7reportEnabled === '1') { ids.push(String(u.id)); await safe(() => R.sadd('v7:report-users', String(u.id)), null); }
      }
    }
    const out = { ok: true, at: now, dhakaDate: dh.date, dhakaHour: dh.hour, checked: 0, sent: 0, skipped: 0, errors: 0, results: [] };
    for (const uid of ids.slice(0, 1000)) {
      out.checked++;
      try {
        const user = await loadUser(uid);
        if (!user || user.v7reportEnabled !== '1') { out.skipped++; continue; }
        const settings = reportSettings(user);
        if (settings.hour !== dh.hour) { out.skipped++; continue; }
        if (user.v7reportLastSent === dh.date) { out.skipped++; out.results.push({ uid: String(uid), sent: false, reason: 'already-sent-today' }); continue; }
        const r = await sendReport(uid, user, settings.channel, now);
        if (r.sent) {
          await R.hset('user:' + uid, { v7reportLastSent: dh.date });
          out.sent++;
          out.results.push({ uid: String(uid), sent: true, channel: settings.channel, reason: r.reason || '' });
        } else {
          out.errors++;
          out.results.push({ uid: String(uid), sent: false, channel: settings.channel, reason: r.reason || 'send-failed' });
        }
      } catch (e) {
        out.errors++;
        out.results.push({ uid: String(uid), sent: false, reason: str(e && e.message, 120) });
      }
    }
    return out;
  }

  /* ================= payment hooks ================= */
  async function freshPayment(p) {
    if (!p || !p.ref) return p || null;
    const fresh = await safe(() => R.hgetall('payment:' + p.ref), null);
    return fresh && fresh.ref ? { ...p, ...fresh } : p;
  }
  async function onVerifying(p0) {
    const p = await freshPayment(p0);
    if (!p || !p.ref || !p.uid) return { ok: false, skipped: true, reason: 'no-payment' };
    if (p.status && p.status !== 'verifying') return { ok: false, skipped: true, reason: 'status-' + p.status };
    if (num(p.v7tgVerifyingAt) && Date.now() - num(p.v7tgVerifyingAt) < 600000) {
      return { ok: false, skipped: true, reason: 'already-notified' };
    }
    const user = await loadUser(p.uid);
    if (!user || !user.telegramBotToken || !user.telegramChatId) {
      return { ok: false, skipped: true, reason: 'telegram-not-configured' };
    }
    const text = [
      'Payment pending verification',
      'Ref: ' + p.ref,
      'Amount: Tk ' + money(p.payAmount || p.amount),
      p.method ? 'Method: ' + p.method : '',
      p.sender ? 'Sender: ' + p.sender : '',
      p.trx ? 'TrxID: ' + p.trx : '',
      p.customerName ? 'Customer: ' + p.customerName : '',
      p.note ? 'Note: ' + str(p.note, 120) : '',
      user.v7tgSecret ? 'Tap Approve only after matching your SMS/app record.' : 'Set up the Telegram webhook in Dashboard to approve from here.',
    ].filter(Boolean).join('\n');
    let r = await tgText(p.uid, user, text, user.v7tgSecret ? { replyMarkup: approveKeyboard(p.ref) } : {});
    if (!r.ok && user.v7tgSecret) r = await tgText(p.uid, user, text); /* buttons failed: plain text still alerts */
    if (r.ok) await safe(() => R.hset('payment:' + p.ref, { v7tgVerifyingAt: Date.now() }), null);
    return { ok: !!r.ok, skipped: !!r.skipped, error: r.error || '', buttons: !!user.v7tgSecret };
  }
  function invoiceWhatsappLink(p, user) {
    const phoneRaw = p.customerPhone || p.sender || '';
    if (!isBdMobile(phoneRaw)) return '';
    const biz = (user && (user.businessName || user.name)) || 'Kryo Pay';
    const link = p.invoiceRef
      ? frontBase() + '/app.html#/invoice/' + p.invoiceRef
      : frontBase() + '/app.html#/c/' + p.ref;
    const text = [
      'Assalamu alaikum' + (p.customerName ? ' ' + p.customerName : '') + ',',
      'Payment received. Thank you.',
      biz,
      'Ref: ' + p.ref,
      'Amount: Tk ' + money(p.payAmount || p.amount),
      p.method ? 'Method: ' + p.method : '',
      p.trx ? 'TrxID: ' + p.trx : '',
      p.note ? 'For: ' + str(p.note, 120) : '',
      'Receipt: ' + link,
    ].filter(Boolean).join('\n');
    return 'https://wa.me/' + bdPhone(phoneRaw) + '?text=' + encodeURIComponent(text);
  }
  async function onPaid(p0) {
    const p = await freshPayment(p0);
    if (!p || !p.ref || !p.uid) return { ok: false, skipped: true, reason: 'no-payment', whatsappLink: '', whatsappAutoSent: false };
    if (num(p.v7PaidNotifiedAt)) {
      return { ok: false, skipped: true, reason: 'already-notified', whatsappLink: p.v7WhatsappLink || '', whatsappAutoSent: false };
    }
    const user = await loadUser(p.uid);
    const whatsappLink = invoiceWhatsappLink(p, user);
    const text = [
      'Payment successful',
      'Ref: ' + p.ref,
      'Amount: Tk ' + money(p.payAmount || p.amount),
      p.method ? 'Method: ' + p.method : '',
      p.trx ? 'TrxID: ' + p.trx : '',
      whatsappLink ? 'Send invoice on WhatsApp (tap to send, not auto-sent): ' + whatsappLink : '',
    ].filter(Boolean).join('\n');
    const telegram = await tgText(p.uid, user, text);
    if (whatsappLink) {
      await safe(() => R.hset('payment:' + p.ref, { v7WhatsappLink: whatsappLink, v7InvoiceAt: Date.now() }), null);
      await safe(() => pushNotif(p.uid, 'v7-invoice', 'Invoice ready to send on WhatsApp', 'WhatsApp-এ পাঠানোর জন্য ইনভয়েস তৈরি',
        p.ref + ' - Tk ' + money(p.payAmount || p.amount) + '. Tap to send (not auto-sent): ' + whatsappLink), null);
    }
    if (telegram.ok || telegram.skipped) {
      await safe(() => R.hset('payment:' + p.ref, { v7PaidNotifiedAt: Date.now() }), null);
    }
    return {
      ok: !!telegram.ok, skipped: !!telegram.skipped, telegram,
      whatsappLink, whatsappAutoSent: false,
      note: whatsappLink
        ? 'WhatsApp invoice is a wa.me link for the merchant to tap and send. It was not auto-sent.'
        : 'No valid customer BD mobile number on this payment, so no WhatsApp invoice link was made.',
      noteBn: whatsappLink
        ? 'WhatsApp ইনভয়েস একটি wa.me link, মার্চেন্ট tap করে পাঠাবেন। Auto-send হয়নি।'
        : 'এই পেমেন্টে সঠিক কাস্টমার BD মোবাইল নম্বর নেই, তাই WhatsApp ইনভয়েস link তৈরি হয়নি।',
    };
  }

  /* ================= overview / guide ================= */
  function guideSteps(state) {
    return [
      { key: 'telegram-token', done: state.telegram.hasBotToken, title: 'Add Telegram bot token and chat ID', titleBn: 'Telegram bot token ও chat ID বসান', body: 'Create a bot with BotFather, then save the token and your chat ID in Settings.', bodyBn: 'BotFather দিয়ে bot তৈরি করে token ও chat ID সেটিংসে বসান।' },
      { key: 'telegram-webhook', done: state.telegram.webhookSet, title: 'Setup webhook for Approve/Reject buttons', titleBn: 'Approve/Reject বাটনের জন্য webhook setup করুন', body: 'Tap Setup webhook once. After that, pending payments arrive in Telegram with buttons.', bodyBn: 'একবার Setup webhook চাপুন। এরপর pending পেমেন্ট Telegram-এ বাটনসহ আসবে।' },
      { key: 'sms-device', done: state.smsSync.onlineCount > 0, title: 'Keep the SMS app online', titleBn: 'SMS অ্যাপ online রাখুন', body: 'Paired phone online and not paused means payment SMS can auto-match.', bodyBn: 'Pair করা ফোন online ও paused না থাকলে পেমেন্ট SMS auto-match হতে পারে।' },
      { key: 'sms-test', done: !!state.smsSync.lastTestAt, title: 'Send an SMS test from the app', titleBn: 'অ্যাপ থেকে SMS test পাঠান', body: 'Open the app and tap Test SMS. The server cannot send an SMS to your phone.', bodyBn: 'অ্যাপ খুলে Test SMS চাপুন। সার্ভার আপনার ফোনে SMS পাঠাতে পারে না।' },
      { key: 'daily-report', done: state.report.enabled, title: 'Turn on the daily report', titleBn: 'দৈনিক রিপোর্ট চালু করুন', body: 'Choose a Dhaka hour and Telegram or WhatsApp link delivery.', bodyBn: 'ঢাকার সময় ও Telegram অথবা WhatsApp link delivery বাছুন।' },
      { key: 'countdown', done: state.offers.length > 0, title: 'Create a countdown offer link', titleBn: 'Countdown offer link তৈরি করুন', body: 'Amount, minutes and optional discount. Checkout shows the countdown.', bodyBn: 'পরিমাণ, মিনিট ও চাইলে discount দিন। Checkout-এ countdown দেখাবে।' },
      { key: 'fraud', done: state.fraudRecent.length > 0, title: 'Check a suspicious screenshot text', titleBn: 'সন্দেহজনক স্ক্রিনশটের লেখা যাচাই করুন', body: 'Paste the text before accepting. It is text/metadata analysis, not OCR.', bodyBn: 'গ্রহণের আগে লেখা paste করুন। এটি লেখা/metadata বিশ্লেষণ, OCR নয়।' },
    ];
  }
  async function overview(uid) {
    const user = await loadUser(uid);
    if (!user) fail(401, 'Please log in', 'লগইন করুন');
    const [sync, board, offers, fraud] = await Promise.all([
      smsSync(uid, user), leaderboard(uid), myOffers(uid), fraudRecent(uid),
    ]);
    const state = {
      telegram: telegramState(user),
      report: reportSettings(user),
      smsSync: sync,
      leaderboard: board.top,
      leaderboardMonth: board.month,
      myRank: board.myRank,
      myVolume: board.myVolume,
      reward: rewardState(user, board),
      points: num(user.v7points),
      offers, countdownOffers: offers,
      fraudRecent: fraud,
      serverVersion: version(),
    };
    state.guide = guideSteps(state);
    state.guideSteps = state.guide;
    return state;
  }

  /* ================= router ================= */
  async function handle(seg, m, B, req, q) {
    B = B || {}; q = q || {}; req = req || { headers: {} };
    const a0 = seg[0] || '', a1 = seg[1] || '', a2 = seg[2] || '';

    /* ---------- public ---------- */
    if (a0 === 'v7-public') {
      if (a1 === 'telegram' && a2 && m === 'POST') {
        const uid = str(a2, 80);
        const user = await loadUser(uid);
        const secret = str(req.headers['x-telegram-bot-api-secret-token'], 300);
        const stored = (user && user.v7tgSecret) || '';
        const secretOk = !!stored && secret.length === stored.length &&
          crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(stored));
        if (!user || !secretOk) return { code: 401, body: { ok: false, error: 'Invalid webhook secret' } };

        const cb = B.callback_query;
        if (cb) {
          const data = str(cb.data, 120);
          const chatId = cb.message && cb.message.chat ? String(cb.message.chat.id) : '';
          let answer = 'Done';
          if (data.startsWith('v7test:')) {
            answer = 'Test button works. No payment was changed.';
          } else {
            const mm = data.match(/^(approve|reject):([A-Za-z0-9_-]{3,40})$/);
            if (!mm) answer = 'Unknown button';
            else if (user.telegramChatId && chatId && chatId !== String(user.telegramChatId)) answer = 'Not authorized for this merchant';
            else {
              const ref = mm[2];
              const pay = await safe(() => R.hgetall('payment:' + ref), null);
              if (!pay || String(pay.uid) !== String(uid)) answer = 'Payment not found for this merchant';
              else if (!['verifying', 'created'].includes(pay.status)) answer = 'Already ' + pay.status;
              else if (!finalize) answer = 'Finalize is not available on this server';
              else {
                const done = await finalize(ref, mm[1] === 'approve' ? 'paid' : 'failed', mm[1] === 'approve' ? 'telegram-approve' : 'telegram-reject');
                answer = done ? (mm[1] === 'approve' ? 'Approved: payment marked paid' : 'Rejected: payment marked failed')
                  : 'Could not update. It may already be processed.';
                if (done) await safe(() => pushActivity('v7-telegram-' + mm[1], ref, uid), null);
              }
            }
          }
          if (cb.id) await tgCall(user, 'answerCallbackQuery', { callback_query_id: cb.id, text: answer, show_alert: false });
          return { body: { ok: true, answer } };
        }

        const msg = B.message || B.edited_message;
        if (msg && typeof msg.text === 'string') {
          const cmd = msg.text.trim().split(/\s+/)[0].toLowerCase().replace(/@.*$/, '');
          const chatId = msg.chat ? String(msg.chat.id) : (user.telegramChatId || '');
          if (user.telegramChatId && chatId && chatId !== String(user.telegramChatId)) {
            return { body: { ok: true, ignored: 'chat-mismatch' } };
          }
          if (cmd === '/report') {
            const { text } = await buildReport(uid, user, Date.now());
            const r = await tgText(uid, user, text, { chatId, force: true });
            return { body: { ok: true, sent: !!r.ok } };
          }
          if (cmd === '/start' || cmd === '/help') {
            const r = await tgText(uid, user,
              'Kryo Pay alerts are connected.\nPending payments will arrive here with Approve/Reject buttons.\nSend /report for today\'s report.',
              { chatId, force: true });
            return { body: { ok: true, sent: !!r.ok } };
          }
        }
        return { body: { ok: true, ignored: true } };
      }

      if (a1 === 'offer' && a2 && m === 'GET') {
        const ref = str(a2, 60).replace(/[^A-Za-z0-9_-]/g, '');
        const offer = await safe(() => R.hgetall('v7offer:' + ref), null);
        if (!offer || !offer.ref) fail(404, 'Offer not found', 'Offer পাওয়া যায়নি');
        const pay = await safe(() => R.hgetall('payment:' + ref), null);
        const owner = await safe(() => R.hgetall('user:' + offer.uid), null);
        return { body: { ok: true, offer: { ...pubOffer(offer, pay), merchant: (owner && (owner.businessName || owner.name)) || '' } } };
      }

      if (a1 === 'status' && m === 'GET') {
        const g = await safe(() => getGlobal(), {}) || {};
        let dbOk = false, dbMs = null;
        const t0 = Date.now();
        try { await R.cmd('PING'); dbOk = true; dbMs = Date.now() - t0; }
        catch {
          try { await R.hgetall('global:settings'); dbOk = true; dbMs = Date.now() - t0; } catch {}
        }
        const methodKeys = await safe(() => R.smembers('methods'), []) || [];
        const methodRows = methodKeys.length
          ? (await safe(() => R.hgetallMany(methodKeys.map(k => 'method:' + k)), []) || []).filter(Boolean) : [];
        const methods = methodRows.map(x => ({ key: x.key, name: x.name || x.key, enabled: x.enabled === '1' }))
          .sort((a, b) => a.name.localeCompare(b.name));
        const cron = await safe(() => R.hgetall('b7:cron'), null) || {};
        const lastCron = num(cron.lastRun);
        const cronAgeMin = lastCron ? Math.round((Date.now() - lastCron) / 60000) : null;
        const maintenance = g.maintenance === '1';
        const services = [
          { key: 'api', name: 'API', status: 'operational' },
          { key: 'database', name: 'Database', status: dbOk ? 'operational' : 'degraded' },
          { key: 'checkout', name: 'Checkout', status: maintenance ? 'maintenance' : (dbOk ? 'operational' : 'degraded') },
          { key: 'cron', name: 'Background jobs (cron)', status: !lastCron ? 'unknown' : (cronAgeMin <= 30 ? 'operational' : 'delayed') },
          { key: 'sms-sync', name: 'SMS sync', status: 'unknown', note: 'Not probed globally; per-merchant device status is in the dashboard.' },
          { key: 'telegram', name: 'Telegram alerts', status: 'unknown', note: 'Not probed globally; configured per merchant with their own bot.' },
        ];
        return { body: {
          ok: dbOk && !maintenance,
          status: maintenance ? 'maintenance' : (dbOk ? 'operational' : 'degraded'),
          version: version(),
          serverVersion: version(),
          uptimeSec: Math.floor(process.uptime ? process.uptime() : (Date.now() - startedAt) / 1000),
          checkedAt: Date.now(),
          database: { ok: dbOk, ms: dbMs },
          dbOk,
          maintenance,
          methods,
          methodsEnabled: methods.filter(x => x.enabled).length,
          lastCron,
          cronAgeMin,
          incidents: [],
          incidentsNote: 'No incident feed is connected; this list is empty unless the admin posts one. No demo incidents are shown.',
          demo: false,
          services,
        } };
      }
      return null;
    }

    /* ---------- admin ---------- */
    if (a0 === 'v7-admin') {
      if (a1 === 'map' && m === 'GET') {
        needAdmin(req);
        const now = Date.now();
        const dayStart = dhakaDayStart(now);
        const ids = (await safe(() => R.smembers('users:all'), []) || []).slice(0, 1000);
        const users = ids.length ? (await safe(() => R.hgetallMany(ids.map(i => 'user:' + i)), []) || []).filter(Boolean) : [];
        const byDivision = {};
        const recent = [];
        let totalCount = 0, totalAmount = 0, fallbackCount = 0;
        for (const u of users) {
          const division = str(u.division, 60);
          const label = division || 'Dhaka';
          const pays = await userPayments(u.id, 500);
          for (const p of pays) {
            if (p.status !== 'paid' || paidAtOf(p) < dayStart) continue;
            const amt = num(p.amount);
            byDivision[label] = byDivision[label] || { division: label, count: 0, amount: 0, fallbackCount: 0 };
            byDivision[label].count++;
            byDivision[label].amount += amt;
            if (!division) { byDivision[label].fallbackCount++; fallbackCount++; }
            totalCount++; totalAmount += amt;
            recent.push({
              ref: p.ref, amount: money(amt), method: p.method || '',
              division: label, divisionFallback: !division,
              created: num(p.created), paidAt: paidAtOf(p),
            });
          }
        }
        const divisions = Object.values(byDivision)
          .map(d => ({ ...d, amount: money(d.amount), divisionFallback: d.fallbackCount === d.count }))
          .sort((a, b) => b.amount - a.amount);
        recent.sort((a, b) => b.paidAt - a.paidAt);
        return { body: {
          ok: true, date: dhakaParts(now).date, timezone: 'Asia/Dhaka',
          divisions, recent: recent.slice(0, 20),
          totalCount, totalAmount: money(totalAmount), fallbackCount,
          note: 'Division is the merchant division (user.division). Merchants without a division set are counted under Dhaka and labelled fallback. No customer or merchant personal data is included.',
          noteBn: 'Division হলো মার্চেন্টের division (user.division)। Division বসানো না থাকলে Dhaka-তে ধরা হয়েছে এবং fallback বলে চিহ্নিত। কাস্টমার বা মার্চেন্টের ব্যক্তিগত তথ্য নেই।',
        } };
      }
      return null;
    }

    /* ---------- merchant ---------- */
    if (a0 !== 'v7') return null;
    const uid = String(needUser(req));
    const user = await loadUser(uid);
    if (!user) fail(401, 'Please log in', 'লগইন করুন');

    if (a1 === 'overview' && m === 'GET') return { body: { ok: true, ...(await overview(uid)) } };
    if (a1 === 'sms-sync' && m === 'GET') return { body: { ok: true, smsSync: await smsSync(uid, user) } };

    if (a1 === 'sms-test' && m === 'POST') {
      const at = Date.now();
      await R.hset('user:' + uid, { v7smsTestAt: at, v7smsTestRequestedAt: at });
      await safe(() => pushActivity('v7-sms-test-request', 'Merchant requested SMS test from dashboard', uid), null);
      const sync = await smsSync(uid, { ...user, v7smsTestAt: at, v7smsTestRequestedAt: at });
      return { body: {
        ok: true, requestedAt: at, smsSync: sync,
        instructions: [
          'Open the Kryo Pay SMS app on the paired phone.',
          'Check it shows Paired/Connected and SMS forwarding is not paused.',
          'Tap Test SMS in the app. The app pings the server; the server cannot send an SMS to your phone.',
          'Then send a small real payment SMS test and watch it appear in SMS Sync.',
        ],
        instructionsBn: [
          'Pair করা ফোনে Kryo Pay SMS অ্যাপ খুলুন।',
          'Paired/Connected দেখাচ্ছে কিনা এবং SMS forwarding paused নয় কিনা দেখুন।',
          'অ্যাপে Test SMS চাপুন। অ্যাপ সার্ভারে ping পাঠায়; সার্ভার আপনার ফোনে SMS পাঠাতে পারে না।',
          'এরপর ছোট একটি আসল পেমেন্ট SMS টেস্ট করে SMS Sync-এ আসে কিনা দেখুন।',
        ],
        note: 'This records the request only. The actual device test runs from the mobile app endpoint.',
        noteBn: 'এটি শুধু অনুরোধটি রেকর্ড করে। আসল device test মোবাইল অ্যাপের endpoint থেকে চলে।',
      } };
    }

    if (a1 === 'telegram' && a2 === 'setup' && m === 'POST') {
      const upd = {};
      if (B.botToken !== undefined && str(B.botToken)) {
        const tk = str(B.botToken, 120);
        if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(tk)) fail(422, 'Telegram bot token looks invalid', 'Telegram bot token সঠিক মনে হচ্ছে না');
        upd.telegramBotToken = tk;
      }
      if (B.chatId !== undefined && str(B.chatId)) upd.telegramChatId = str(B.chatId, 40);
      if (Object.keys(upd).length) { await R.hset('user:' + uid, upd); Object.assign(user, upd); }
      if (!user.telegramBotToken) fail(422, 'Set your Telegram bot token first (Settings, or send botToken here)', 'আগে Telegram bot token বসান (সেটিংসে, অথবা এখানে botToken পাঠান)');
      const secret = rand(24);
      const webhookUrl = apiBase(req) + '/api/v7-public/telegram/' + encodeURIComponent(uid);
      const r = await tgCall(user, 'setWebhook', {
        url: webhookUrl, secret_token: secret,
        allowed_updates: ['message', 'callback_query'],
        drop_pending_updates: false,
      });
      if (!r.ok) {
        return { body: { ok: false, configured: telegramState(user).configured, webhookSet: !!user.v7tgSecret,
          webhookUrl, error: r.error || 'Telegram rejected setWebhook',
          errorBn: 'Telegram webhook setup নেয়নি। Bot token ও backend URL (https) ঠিক আছে কিনা দেখুন।' } };
      }
      await R.hset('user:' + uid, { v7tgSecret: secret, v7tgWebhookAt: Date.now(), v7tgWebhookUrl: webhookUrl });
      Object.assign(user, { v7tgSecret: secret, v7tgWebhookAt: Date.now(), v7tgWebhookUrl: webhookUrl });
      await safe(() => audit('v7-telegram-setup', uid), null);
      return { body: { ok: true, telegram: telegramState(user), webhookUrl,
        note: 'Webhook set. Pending payments will now arrive with Approve/Reject buttons. Send /report to the bot for today\'s report.',
        noteBn: 'Webhook setup হয়েছে। এখন pending পেমেন্ট Approve/Reject বাটনসহ আসবে। আজকের রিপোর্টের জন্য bot-কে /report পাঠান।' } };
    }

    if (a1 === 'telegram' && a2 === 'test' && m === 'POST') {
      if (!user.telegramBotToken || !user.telegramChatId) {
        fail(422, 'Set Telegram bot token and chat ID in Settings first', 'আগে সেটিংসে Telegram bot token ও chat ID বসান');
      }
      const text = 'Kryo Pay Telegram test\nThis is a test message only. The buttons below are test buttons and do not change any payment.';
      const markup = { inline_keyboard: [[
        { text: 'Approve (test)', callback_data: 'v7test:approve' },
        { text: 'Reject (test)', callback_data: 'v7test:reject' },
      ]] };
      const r = user.v7tgSecret
        ? await tgText(uid, user, text, { replyMarkup: markup, force: true })
        : await tgText(uid, user, text + '\nSetup webhook to enable real Approve/Reject buttons.', { force: true });
      return { body: { ok: !!r.ok, sent: !!r.ok, buttons: !!user.v7tgSecret, error: r.error || '',
        errorBn: r.ok ? '' : 'Telegram test পাঠানো যায়নি। Bot token, chat ID এবং bot-কে /start পাঠানো হয়েছে কিনা দেখুন।' } };
    }

    if (a1 === 'report' && a2 === 'settings' && m === 'POST') {
      const enabled = B.enabled === true || B.enabled === '1' || B.enabled === 1 || B.enabled === 'true';
      const hour = clampInt(B.hour, 0, 23, reportSettings(user).hour);
      const channel = str(B.channel, 20).toLowerCase() === 'whatsapp' ? 'whatsapp' : 'telegram';
      await R.hset('user:' + uid, {
        v7reportEnabled: enabled ? '1' : '', v7reportHour: hour, v7reportChannel: channel,
      });
      if (enabled) await safe(() => R.sadd('v7:report-users', uid), null);
      else await safe(() => R.srem('v7:report-users', uid), null);
      await safe(() => audit('v7-report-settings', uid + ' ' + (enabled ? 'on' : 'off') + ' ' + hour + ' ' + channel), null);
      const fresh = await loadUser(uid) || user;
      return { body: { ok: true, report: reportSettings(fresh) } };
    }

    if (a1 === 'report' && a2 === 'send-now' && m === 'POST') {
      const channel = str(B.channel, 20).toLowerCase()
        ? (str(B.channel, 20).toLowerCase() === 'whatsapp' ? 'whatsapp' : 'telegram')
        : reportSettings(user).channel;
      const r = await sendReport(uid, user, channel, Date.now());
      return { body: { ok: true, ...r } };
    }

    if (a1 === 'fraud' && a2 === 'check' && m === 'POST') {
      const check = await fraudCheck(uid, user, B);
      return { body: { ok: true, check, score: check.score, trustScore: check.trustScore, level: check.level, reasons: check.reasons } };
    }

    if (a1 === 'countdown' && m === 'POST') {
      if (!createPayment) fail(503, 'Payment creation is not available', 'পেমেন্ট তৈরি এখন সম্ভব নয়');
      const amount = money(num(B.amount, NaN));
      if (!isFinite(amount) || amount < 1 || amount > 500000) fail(422, 'Amount must be between Tk 1 and Tk 500,000', 'পরিমাণ Tk 1 থেকে Tk 500,000-এর মধ্যে হতে হবে');
      const minutes = clampInt(B.minutes, 1, 10080, 60);
      const discountPct = Math.min(90, Math.max(0, num(B.discountPct, 0)));
      const discountAmount = money(amount * discountPct / 100);
      const payAmount = money(amount - discountAmount);
      if (payAmount < 1) fail(422, 'Discount leaves less than Tk 1 to pay. Reduce the discount.', 'Discount-এর পর Tk 1-এর কম থাকে। Discount কমান।');
      const note = str(B.note, 200) || 'Countdown offer';
      const expiresAt = Date.now() + minutes * 60000;
      /* Core createPayment has no expiry opt (expiresAt = merchant verify
         window), so the offer is stored in v7offer:<ref> for the checkout
         countdown and the payment expiry is then set to the offer expiry. */
      const ref = String(await createPayment(uid, payAmount, note, '', '', {
        source: 'v7-countdown', purpose: 'countdown_offer',
        discount: discountAmount,
        customerName: str(B.customerName, 100), customerPhone: str(B.customerPhone, 20),
        customerEmail: str(B.customerEmail, 120),
        metadata: { v7Countdown: true, originalAmount: amount, discountPct, minutes, expiresAt },
      }));
      const offer = {
        ref, uid, amount, payAmount, discountPct, discountAmount,
        note, minutes, created: Date.now(), expiresAt,
      };
      await R.hset('v7offer:' + ref, offer);
      await R.zadd('user:' + uid + ':v7offers', offer.created, ref);
      await safe(() => R.hset('payment:' + ref, { expiresAt, v7Countdown: '1', v7OfferExpiresAt: expiresAt }), null);
      await safe(() => audit('v7-countdown', uid + ' ' + ref + ' Tk ' + payAmount + ' ' + minutes + 'm'), null);
      const pub = pubOffer(offer, { status: 'created' });
      return { body: { ok: true, ref, checkoutUrl: pub.checkoutUrl, expiresAt, offer: pub,
        note: 'Share the checkout link before the countdown ends. After expiry the payment link expires too.',
        noteBn: 'Countdown শেষ হওয়ার আগে checkout link শেয়ার করুন। মেয়াদ শেষ হলে পেমেন্ট link-এরও মেয়াদ শেষ হবে।' } };
    }

    if (a1 === 'leaderboard' && m === 'GET') {
      const board = await leaderboard(uid);
      return { body: { ok: true, ...board, reward: rewardState(user, board) } };
    }

    if (a1 === 'reward' && a2 === 'claim' && m === 'POST') {
      const board = await leaderboard(uid);
      const state = rewardState(user, board);
      if (state.claimedThisMonth) {
        return { body: { ok: false, claimed: false, alreadyClaimed: true, points: state.points, reward: state,
          error: 'Reward already claimed this month', errorBn: 'এই মাসের reward আগেই claim করা হয়েছে' } };
      }
      if (!state.eligible) {
        fail(422, 'Only this month\'s top 3 merchants can claim reward points. Your rank: ' + (state.myRank || 'unranked'),
          'শুধু এই মাসের top 3 মার্চেন্ট reward points claim করতে পারবেন। আপনার rank: ' + (state.myRank || 'unranked'));
      }
      const points = state.points + state.claimablePoints;
      await R.hset('user:' + uid, { v7points: points, v7rewardClaimedMonth: state.month });
      await safe(() => audit('v7-reward-claim', uid + ' rank ' + state.myRank + ' +' + state.claimablePoints + ' ' + state.month), null);
      await safe(() => pushNotif(uid, 'v7-reward', 'Reward points claimed: +' + state.claimablePoints,
        'Reward points claim হয়েছে: +' + state.claimablePoints, 'Rank ' + state.myRank + ' this month. Points only, no cash.'), null);
      const fresh = await loadUser(uid) || { ...user, v7points: points, v7rewardClaimedMonth: state.month };
      return { body: { ok: true, claimed: true, claimedPoints: state.claimablePoints, points, rank: state.myRank,
        reward: rewardState(fresh, board),
        note: 'Points only, no cash value.', noteBn: 'শুধু পয়েন্ট, টাকার মূল্য নেই।' } };
    }

    return null;
  }

  return { handle, onPaid, onVerifying, processDaily, _internals: { dhakaParts, parseFraudText, reportSettings, telegramState } };
};
