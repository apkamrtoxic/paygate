'use strict';
/* Kryo Pay merchant subscription system backend.
   Factory: module.exports = function (C) -> { handle(seg, m, B, req, q), processSubs(opts?) }
   C = { R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit,
         pushNotif, pubPay, createPayment, sendEmail, emailProviderSet,
         sendWebhook, origin, throttle, B7, sha, FRONTEND_BASE, apiAuth }

   Routes:
     Merchant (API key via C.apiAuth, else bearer needUser):
       POST/GET /api/subs/plans            create / list (POST {id,...} updates,
                                           POST {act:'delete',id} deletes)
       GET      /api/subs/plans/<id>
       POST     /api/subs/subscriptions    {planId,customerName,customerEmail,customerPhone}
       GET      /api/subs/subscriptions    ?status=&planId=
       POST     /api/subs/subscriptions/cancel {id}
       GET      /api/subs/subscriptions/status?id=  OR  ?email=&planId=
       GET      /api/subs                  overview counts
     Public:
       GET  /api/subs-public/plan/<id>
       POST /api/subs-public/subscribe     {planId,name,email,phone}
       GET  /api/subs-public/manage/<subId>?key=accessKey
       POST /api/subs-public/manage/<subId>/cancel|renew {key}

   Honesty rule: Bangladesh MFS (bKash/Nagad/Rocket) has NO auto-debit for
   merchants here. A subscription is a schedule + reminder + one-click pay
   link. Every response carries autoDebit:false and renewalNote/renewalNoteBn.
   Nothing in this module charges a customer automatically.

   Lifecycle: pending (first payment unpaid) -> active (paid)
              trialing (trialDays>0, no payment yet) -> past_due at trial end
              active -> past_due at nextBilling -> active again when the
              renewal payment is paid, else cancelled after graceDays.
   processSubs() (called from core processQueues/cron) checks linked payment
   status, sends dunning reminders at due, +1, +3, +7 days (fresh pay link
   each time, email if a provider is set, WhatsApp wa.me link stored for the
   merchant to send manually), and cancels after the grace period.
   Webhooks (merchant user.webhookUrl + optional plan.webhookUrl):
   subscription.created / .activated / .renewed / .past_due / .cancelled

   Storage:
     subplan:<id>                 hash, plan (soft-deleted with deleted=1)
     user:<uid>:subplans          zset created -> planId
     subscription:<id>            hash, subscription (plan terms snapshotted,
                                  accessKey stored only as sha256 hash)
     user:<uid>:subscriptions     zset created -> subId
     subs:due                     zset next-check score -> subId (processSubs)
     subs:all                     set of subIds (fallback scan) */
const crypto = require('crypto');

module.exports = function (C) {
  C = C || {};
  const R = C.R;
  if (!R || typeof R.cmd !== 'function') throw new Error('subs: C.R with cmd() is required');
  const fail = C.fail || ((c, en, bn) => { const e = new Error(en); e.http = c; e.bn = bn || en; throw e; });
  const parseJ = C.parseJ || ((v, d) => { try { const x = JSON.parse(v || ''); return x == null ? d : x; } catch { return d; } });
  const money = C.money || (v => Math.round(Number(v) * 100) / 100);
  const rand = C.rand || (n => crypto.randomBytes(n).toString('hex'));
  const getGlobal = C.getGlobal || (async () => ({}));
  const needUser = C.needUser || (() => fail(401, 'Please log in', 'লগইন করুন'));
  const audit = C.audit || (async () => {});
  const pushNotif = C.pushNotif || (async () => {});
  const throttle = C.throttle || (async () => {});
  const sha = C.sha || (v => crypto.createHash('sha256').update(String(v)).digest('hex'));
  const sendEmail = C.sendEmail || null;
  const emailProviderSet = C.emailProviderSet || (() => false);
  const sendWebhook = C.sendWebhook || null;
  const createPayment = C.createPayment || null;
  const B7 = C.B7 || null;

  const DAY = 86400000;
  const RETRY_DAYS = [1, 3, 7]; // dunning retries after the due-date reminder
  const NOTE_EN = 'No MFS auto-debit: the customer gets a reminder with a one-click pay link each period and pays manually. Nothing is charged automatically.';
  const NOTE_BN = 'MFS auto-debit নেই: প্রতি মেয়াদে কাস্টমার reminder ও one-click pay link পাবেন এবং নিজে পেমেন্ট করবেন। অটোমেটিক কোনো টাকা কাটা হবে না।';
  const honest = () => ({ autoDebit: false, renewalNote: NOTE_EN, renewalNoteBn: NOTE_BN });

  function frontBase() {
    try { const v = typeof C.FRONTEND_BASE === 'function' ? C.FRONTEND_BASE() : C.FRONTEND_BASE; if (v) return String(v).replace(/\/$/, ''); } catch {}
    return 'https://kryopay.kesug.com';
  }
  const baseOf = req => { try { return String((C.origin && C.origin(req)) || frontBase()).replace(/\/$/, ''); } catch { return frontBase(); } };
  const num = (v, d) => { const n = Number(String(v == null ? '' : v).replace(/[, ]/g, '')); return isFinite(n) ? n : (d || 0); };
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const emailOk = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || ''));
  const cleanId = v => { const s = str(v, 80); return /^[A-Za-z0-9_-]{3,80}$/.test(s) ? s : ''; };
  const bdPhone = v => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('880')) return d; if (d.startsWith('0')) return '88' + d; if (d.length === 10 && d.startsWith('1')) return '880' + d; return d; };
  async function safe(fn, dflt) { try { const v = await fn(); return v == null ? dflt : v; } catch { return dflt; } }
  const clampInt = (v, lo, hi, dflt) => { if (v === undefined || v === null || v === '') return dflt; const n = Math.floor(Number(v)); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

  function addInterval(ts, interval, intervalDays) {
    const d = new Date(ts);
    if (interval === 'monthly' || interval === 'yearly') {
      const day = d.getUTCDate();
      d.setUTCDate(1);
      if (interval === 'monthly') d.setUTCMonth(d.getUTCMonth() + 1); else d.setUTCFullYear(d.getUTCFullYear() + 1);
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(day, last));
      return d.getTime();
    }
    return ts + Math.max(1, num(intervalDays, 30)) * DAY;
  }
  const intervalLabel = (interval, days) => interval === 'monthly' ? 'monthly' : interval === 'yearly' ? 'yearly' : ('every ' + Math.max(1, num(days, 30)) + ' days');

  /* ================= plans ================= */
  const subscribeUrlOf = plan => frontBase() + '/app.html#/subscribe/' + plan.id;
  function pubPlan(p, req, counts) {
    if (!p) return null;
    const url = subscribeUrlOf(p, req);
    const embed = '<a href="' + esc(url) + '" target="_blank" rel="noopener" style="display:inline-block;padding:12px 22px;background:#0d9488;color:#ffffff;border-radius:10px;font-family:sans-serif;font-weight:700;text-decoration:none">Subscribe: ' + esc(p.name || 'Plan') + ' - Tk ' + money(p.amount) + '/' + esc(intervalLabel(p.interval, p.intervalDays)) + '</a>';
    return {
      id: p.id, name: p.name || '', amount: money(p.amount), currency: 'BDT',
      interval: p.interval || 'monthly', intervalDays: num(p.intervalDays, 30),
      intervalLabel: intervalLabel(p.interval, p.intervalDays),
      trialDays: num(p.trialDays, 0), graceDays: p.graceDays === '' || p.graceDays == null ? 7 : num(p.graceDays, 7),
      desc: p.desc || '', description: p.desc || '',
      webhookUrl: p.webhookUrl || '', enabled: p.enabled !== '0' && p.deleted !== '1',
      subscribeUrl: url, embed, embedSnippet: embed,
      subscribers: counts ? counts.total : undefined,
      activeSubscribers: counts ? counts.active : undefined,
      created: num(p.created), updated: num(p.updated),
      ...honest(),
    };
  }
  function pubPlanPublic(p, req, merchant) {
    const x = pubPlan(p, req);
    delete x.webhookUrl; delete x.subscribers; delete x.activeSubscribers;
    x.merchant = merchant || '';
    return x;
  }
  async function loadPlan(id) {
    id = cleanId(id); if (!id) return null;
    const p = await safe(() => R.hgetall('subplan:' + id), null);
    return p && p.id ? p : null;
  }
  async function merchantPlans(uid) {
    const ids = await safe(() => R.zrevrange('user:' + uid + ':subplans', 0, 499), []) || [];
    const rows = ids.length ? await safe(() => R.hgetallMany(ids.map(i => 'subplan:' + i)), []) : [];
    return (rows || []).filter(p => p && p.deleted !== '1');
  }
  function planFields(B, existing) {
    const src = existing || {};
    const pick = (k, alt) => (B[k] !== undefined ? B[k] : (alt && B[alt] !== undefined ? B[alt] : src[k]));
    const name = str(pick('name'), 100);
    if (!name) fail(422, 'Plan name is required', 'প্ল্যানের নাম দিন');
    const amount = money(num(pick('amount'), NaN));
    if (!isFinite(amount) || amount < 1 || amount > 500000) fail(422, 'Amount must be between Tk 1 and Tk 500,000', 'পরিমাণ ১ থেকে ৫,০০,০০০ টাকার মধ্যে হতে হবে');
    let interval = str(pick('interval') || 'monthly', 20).toLowerCase();
    if (interval === 'month') interval = 'monthly';
    if (interval === 'year') interval = 'yearly';
    if (!['days', 'monthly', 'yearly'].includes(interval)) fail(422, "interval must be 'days', 'monthly' or 'yearly'", "interval হতে হবে 'days', 'monthly' অথবা 'yearly'");
    const webhookUrl = str(pick('webhookUrl', 'webhook_url'), 300);
    if (webhookUrl && !/^https?:\/\//i.test(webhookUrl)) fail(422, 'webhookUrl must start with http:// or https://', 'webhookUrl http:// বা https:// দিয়ে শুরু হতে হবে');
    const enabledRaw = B.enabled !== undefined ? B.enabled : (B.active !== undefined ? B.active : src.enabled);
    return {
      name, amount, interval,
      intervalDays: clampInt(pick('intervalDays', 'interval_days'), 1, 3650, 30),
      trialDays: clampInt(pick('trialDays', 'trial_days'), 0, 365, 0),
      graceDays: clampInt(pick('graceDays', 'grace_days'), 0, 90, 7),
      desc: str(pick('desc', 'description'), 500),
      webhookUrl,
      enabled: (enabledRaw === false || enabledRaw === '0' || enabledRaw === 0) ? '0' : '1',
    };
  }

  /* ================= subscriptions ================= */
  const manageUrlOf = (sub, req, accessKey) => baseOf(req) + '/app.html#/manage-sub/' + sub.id + (accessKey ? '?key=' + encodeURIComponent(accessKey) : '');
  const isActiveStatus = s => s === 'active' || s === 'trialing';
  function pubSub(s, req) {
    if (!s) return null;
    const now = Date.now();
    return {
      id: s.id, planId: s.planId, planName: s.planName || '',
      amount: money(s.amount), currency: 'BDT',
      interval: s.interval || 'monthly', intervalDays: num(s.intervalDays, 30),
      intervalLabel: intervalLabel(s.interval, s.intervalDays),
      status: s.status, active: isActiveStatus(s.status) && num(s.nextBilling) > now,
      customerName: s.customerName || '', customerEmail: s.customerEmail || '', customerPhone: s.customerPhone || '',
      nextBilling: num(s.nextBilling), trialEndsAt: num(s.trialEndsAt),
      pastDueSince: num(s.pastDueSince), graceEndsAt: num(s.graceEndsAt),
      dunningAttempt: num(s.dunningAttempt), nextRetryAt: num(s.nextRetryAt),
      retryScheduleDays: RETRY_DAYS.slice(),
      lastPaymentRef: s.lastPaymentRef || '', lastPaymentKind: s.lastPaymentKind || '',
      checkoutUrl: s.checkoutUrl || '', whatsappUrl: s.whatsappUrl || '',
      manageUrl: manageUrlOf(s, req),
      lastPaidAt: num(s.lastPaidAt), cancelledAt: num(s.cancelledAt), cancelReason: s.cancelReason || '',
      created: num(s.created), updated: num(s.updated),
      ...honest(),
    };
  }
  async function loadSub(id) {
    id = cleanId(id); if (!id) return null;
    const s = await safe(() => R.hgetall('subscription:' + id), null);
    return s && s.id ? s : null;
  }
  async function merchantSubs(uid) {
    const ids = await safe(() => R.zrevrange('user:' + uid + ':subscriptions', 0, 999), []) || [];
    const rows = ids.length ? await safe(() => R.hgetallMany(ids.map(i => 'subscription:' + i)), []) : [];
    return (rows || []).filter(Boolean);
  }
  function dueScore(s) {
    if (s.status === 'cancelled') return 0;
    // A linked unpaid payment can be paid any time: check it every run.
    if (s.lastPaymentRef && s.appliedPaymentRef !== s.lastPaymentRef) return Date.now();
    if (s.status === 'past_due') return Math.min(num(s.nextRetryAt) || Infinity, num(s.graceEndsAt) || Infinity);
    if (isActiveStatus(s.status)) return num(s.nextBilling) || Date.now();
    return Date.now(); // pending
  }
  async function saveSub(s) {
    s.updated = Date.now();
    await R.hset('subscription:' + s.id, s);
    await R.zadd('user:' + s.uid + ':subscriptions', num(s.created) || Date.now(), s.id);
    await safe(() => R.sadd('subs:all', s.id), null);
    if (s.status === 'cancelled') await safe(() => R.zrem('subs:due', s.id), null);
    else await R.zadd('subs:due', dueScore(s), s.id);
    return s;
  }
  function waUrlOf(s, checkoutUrl) {
    const phone = bdPhone(s.customerPhone);
    if (!phone || phone.length < 11) return '';
    const text = 'Assalamu alaikum ' + (s.customerName || '') + ', your ' + (s.planName || 'subscription') +
      ' renewal of Tk ' + money(s.amount) + ' is due. Pay here (one click, no auto-debit): ' + (checkoutUrl || s.checkoutUrl || '');
    return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text);
  }

  async function emit(event, s, plan, extra) {
    if (!sendWebhook) return 0;
    const owner = await safe(() => R.hgetall('user:' + s.uid), {}) || {};
    const urls = [...new Set([owner.webhookUrl || '', (plan && plan.webhookUrl) || ''].filter(u => /^https?:\/\//i.test(u)))];
    if (!urls.length) return 0;
    const payload = {
      event, eventId: rand(8), timestamp: Date.now(),
      subscription: pubSub(s), plan: plan ? pubPlan(plan) : { id: s.planId, name: s.planName || '', amount: money(s.amount) },
      customer: { name: s.customerName || '', email: s.customerEmail || '', phone: s.customerPhone || '' },
      amount: money(s.amount), status: s.status, nextBilling: num(s.nextBilling),
      checkoutUrl: s.checkoutUrl || '', ...(extra || {}), ...honest(),
    };
    if (payload.plan) delete payload.plan.webhookUrl;
    let sent = 0;
    for (const url of urls) { try { await sendWebhook(s.uid, url, payload); sent++; } catch {} }
    return sent;
  }
  async function emailCustomer(s, subject, text) {
    if (!sendEmail || !s.customerEmail || !emailOk(s.customerEmail)) return false;
    let provider = false;
    try { provider = !!emailProviderSet(); } catch {}
    if (!provider) return false;
    try { return !!(await sendEmail(s.customerEmail, subject, text)); } catch { return false; }
  }
  async function notify(uid, title, titleBn, body) {
    try { await pushNotif(uid, 'subscription', title, titleBn, body); } catch {}
  }

  async function makePayment(s, kind, req, now) {
    if (!createPayment) fail(503, 'Payment creation is not available', 'পেমেন্ট তৈরি এখন সম্ভব নয়');
    const ref = await createPayment(s.uid, money(s.amount),
      ('Subscription: ' + (s.planName || 'plan') + (kind === 'renewal' ? ' (renewal)' : '')).slice(0, 200),
      '', manageUrlOf(s, req),
      {
        customerName: s.customerName || '', customerEmail: s.customerEmail || '', customerPhone: s.customerPhone || '',
        source: 'subscription', purpose: 'subscription',
        metadata: { subscriptionId: s.id, planId: s.planId, kind },
      });
    s.lastPaymentRef = String(ref);
    s.lastPaymentKind = kind;
    s.checkoutUrl = baseOf(req) + '/app.html#/c/' + ref;
    s.whatsappUrl = waUrlOf(s, s.checkoutUrl);
    const hist = parseJ(s.paymentHistory, []);
    hist.push({ ref: String(ref), kind, at: now || Date.now() });
    s.paymentHistory = JSON.stringify(hist.slice(-24));
    return ref;
  }

  function validateCustomer(B) {
    const customerName = str(B.customerName || B.name, 100);
    const customerEmail = str(B.customerEmail || B.email, 120).toLowerCase();
    const customerPhone = str(B.customerPhone || B.phone, 20).replace(/[^0-9+]/g, '');
    if (!customerName) fail(422, 'Customer name is required', 'কাস্টমারের নাম দিন');
    if (customerEmail && !emailOk(customerEmail)) fail(422, 'Customer email is not valid', 'কাস্টমারের ইমেইল সঠিক নয়');
    if (!customerEmail && !customerPhone) fail(422, 'Customer email or phone is required', 'কাস্টমারের ইমেইল অথবা ফোন নম্বর দিন');
    return { customerName, customerEmail, customerPhone };
  }

  async function createSub(plan, cust, req) {
    const now = Date.now();
    const accessKey = rand(16);
    const trialDays = num(plan.trialDays, 0);
    const s = {
      id: 'sub_' + rand(6), uid: String(plan.uid), planId: plan.id, planName: plan.name || '',
      amount: money(plan.amount), interval: plan.interval || 'monthly', intervalDays: num(plan.intervalDays, 30),
      graceDays: plan.graceDays === '' || plan.graceDays == null ? 7 : num(plan.graceDays, 7),
      ...cust,
      status: trialDays > 0 ? 'trialing' : 'pending',
      trialEndsAt: trialDays > 0 ? now + trialDays * DAY : 0,
      nextBilling: trialDays > 0 ? now + trialDays * DAY : addInterval(now, plan.interval, plan.intervalDays),
      accessKeyHash: sha(accessKey),
      lastPaymentRef: '', lastPaymentKind: '', appliedPaymentRef: '', checkoutUrl: '', whatsappUrl: '',
      pastDueSince: 0, graceEndsAt: 0, dunningAttempt: 0, nextRetryAt: 0,
      lastPaidAt: 0, cancelledAt: 0, cancelReason: '', paymentHistory: '[]', lastError: '',
      created: now, updated: now,
    };
    await saveSub(s);
    if (trialDays <= 0) {
      try { await makePayment(s, 'first', req, now); await saveSub(s); }
      catch (e) {
        // No orphan subscription without a pay link.
        await safe(() => R.del('subscription:' + s.id), null);
        await safe(() => R.zrem('user:' + s.uid + ':subscriptions', s.id), null);
        await safe(() => R.zrem('subs:due', s.id), null);
        await safe(() => R.srem('subs:all', s.id), null);
        throw e;
      }
    } else {
      s.whatsappUrl = waUrlOf(s, manageUrlOf(s, req, accessKey));
      await saveSub(s);
    }
    await emit('subscription.created', s, plan, { trial: trialDays > 0 });
    await notify(s.uid, 'New subscription: ' + (plan.name || ''), 'নতুন সাবস্ক্রিপশন: ' + (plan.name || ''),
      cust.customerName + ' - Tk ' + money(plan.amount) + ' (' + s.status + ')');
    await emailCustomer(s,
      'Your ' + (plan.name || 'subscription') + ' subscription',
      'Assalamu alaikum ' + cust.customerName + ',\n\n' +
      (trialDays > 0
        ? 'Your free trial runs until ' + new Date(s.trialEndsAt).toISOString().slice(0, 10) + '. After that we will send a reminder with a one-click pay link. ' + NOTE_EN + '\n'
        : 'Please complete your first payment of Tk ' + money(plan.amount) + ' here: ' + s.checkoutUrl + '\n' + NOTE_EN + '\n') +
      '\nManage your subscription: ' + manageUrlOf(s, req, accessKey) + '\n');
    return { sub: s, accessKey };
  }

  async function cancelSub(s, plan, by, reason, now) {
    if (s.status === 'cancelled') return false;
    s.status = 'cancelled';
    s.cancelledAt = now || Date.now();
    s.cancelReason = str(reason || by || 'cancelled', 100);
    s.nextRetryAt = 0;
    await saveSub(s);
    await emit('subscription.cancelled', s, plan, { cancelledBy: by || '', reason: s.cancelReason });
    await notify(s.uid, 'Subscription cancelled: ' + (s.planName || ''), 'সাবস্ক্রিপশন বাতিল: ' + (s.planName || ''),
      (s.customerName || '') + ' (' + s.cancelReason + ')');
    return true;
  }

  async function renewSub(s, plan, req) {
    const now = Date.now();
    const wasCancelled = s.status === 'cancelled';
    await makePayment(s, 'renewal', req, now);
    if (wasCancelled) { s.status = 'pending'; s.cancelledAt = 0; s.cancelReason = ''; }
    s.lastError = '';
    await saveSub(s);
    return s;
  }

  /* ================= processSubs ================= */
  async function applyPaid(s, plan, pay, now, counts) {
    const paidAt = num(pay.paidAt) || now;
    const was = s.status;
    const kind = s.lastPaymentKind || 'first';
    if (was === 'pending') s.nextBilling = addInterval(paidAt, s.interval, s.intervalDays);
    else s.nextBilling = addInterval(Math.max(num(s.nextBilling), paidAt), s.interval, s.intervalDays);
    s.status = 'active';
    s.lastPaidAt = paidAt;
    s.appliedPaymentRef = String(pay.ref || s.lastPaymentRef);
    s.pastDueSince = 0; s.graceEndsAt = 0; s.dunningAttempt = 0; s.nextRetryAt = 0; s.lastError = '';
    s.whatsappUrl = waUrlOf(s, s.checkoutUrl);
    await saveSub(s);
    const renewed = kind === 'renewal' || was === 'past_due' || was === 'active';
    counts.webhooks += await emit(renewed ? 'subscription.renewed' : 'subscription.activated', s, plan,
      { paymentRef: s.appliedPaymentRef, paidAt });
    if (renewed) counts.renewed++; else counts.activated++;
    await notify(s.uid, 'Subscription paid: ' + (s.planName || ''), 'সাবস্ক্রিপশন পেমেন্ট হয়েছে: ' + (s.planName || ''),
      (s.customerName || '') + ' - Tk ' + money(s.amount) + ', next billing ' + new Date(s.nextBilling).toISOString().slice(0, 10));
    return true;
  }

  async function dunningReminder(s, plan, req, now, counts, first) {
    // Fresh pay link every reminder: checkout links expire, old ones may be dead.
    try { await makePayment(s, 'renewal', req, now); s.lastError = ''; }
    catch (e) { s.lastError = str(e && e.message, 200); counts.errors++; }
    if (!s.whatsappUrl) s.whatsappUrl = waUrlOf(s, s.checkoutUrl);
    await saveSub(s);
    counts.reminders++;
    counts.webhooks += await emit('subscription.past_due', s, plan,
      { attempt: num(s.dunningAttempt), graceEndsAt: num(s.graceEndsAt), retryScheduleDays: RETRY_DAYS.slice() });
    const sent = await emailCustomer(s,
      'Payment due: ' + (s.planName || 'subscription') + ' - Tk ' + money(s.amount),
      'Assalamu alaikum ' + (s.customerName || '') + ',\n\nYour ' + (s.planName || 'subscription') +
      ' renewal of Tk ' + money(s.amount) + ' is due. Pay in one click here: ' + (s.checkoutUrl || manageUrlOf(s, req)) +
      '\n\n' + NOTE_EN + '\nIf payment is not received by ' + new Date(num(s.graceEndsAt) || now).toISOString().slice(0, 10) +
      ', the subscription will be cancelled.\n\nManage: ' + manageUrlOf(s, req) + '\n');
    if (sent) counts.emails++;
    if (first) await notify(s.uid, 'Subscription past due: ' + (s.planName || ''), 'সাবস্ক্রিপশন বকেয়া: ' + (s.planName || ''),
      (s.customerName || '') + ' - Tk ' + money(s.amount) + ' due. Reminder sent with a pay link.');
  }

  async function processSubsInner(now) {
    const counts = { checked: 0, activated: 0, renewed: 0, pastDue: 0, retries: 0, cancelled: 0, reminders: 0, emails: 0, webhooks: 0, errors: 0 };
    let ids = await safe(() => R.zrange('subs:due', 0, 999), []) || [];
    if (!ids.length) ids = (await safe(() => R.smembers('subs:all'), []) || []).slice(0, 1000);
    for (const id of ids) {
      const s = await loadSub(id);
      if (!s) { await safe(() => R.zrem('subs:due', id), null); continue; }
      if (s.status === 'cancelled') { await safe(() => R.zrem('subs:due', id), null); continue; }
      counts.checked++;
      const plan = await loadPlan(s.planId); // may be deleted; sub snapshot still works
      try {
        // 1) Linked payment paid? Activate / renew.
        if (s.lastPaymentRef && s.appliedPaymentRef !== s.lastPaymentRef) {
          const pay = await safe(() => R.hgetall('payment:' + s.lastPaymentRef), null);
          if (pay && pay.status === 'paid') { await applyPaid(s, plan, pay, now, counts); continue; }
        }
        // 2) Trial / active period ended -> past_due + reminder + pay link.
        if (isActiveStatus(s.status) && num(s.nextBilling) > 0 && now >= num(s.nextBilling)) {
          s.status = 'past_due';
          s.pastDueSince = num(s.nextBilling);
          const grace = s.graceDays === '' || s.graceDays == null ? 7 : num(s.graceDays, 7);
          s.graceEndsAt = s.pastDueSince + grace * DAY;
          // Cron was down past the whole grace: give one day after this first
          // notice instead of cancelling with no reminder ever sent.
          if (s.graceEndsAt <= now) s.graceEndsAt = now + DAY;
          s.dunningAttempt = 1;
          s.nextRetryAt = s.pastDueSince + RETRY_DAYS[0] * DAY;
          if (s.nextRetryAt <= now) s.nextRetryAt = now + DAY;
          counts.pastDue++;
          await dunningReminder(s, plan, null, now, counts, true);
          continue;
        }
        // 3) Past due: retry at +1/+3/+7 days, cancel after grace.
        if (s.status === 'past_due') {
          const graceEnds = num(s.graceEndsAt) || (num(s.pastDueSince) + 7 * DAY);
          const retriesLeft = num(s.dunningAttempt) < RETRY_DAYS.length + 1;
          if (now > graceEnds && (!retriesLeft || now > graceEnds + DAY)) {
            if (await cancelSub(s, plan, 'system', 'grace_expired', now)) counts.cancelled++;
            continue;
          }
          if (retriesLeft && num(s.nextRetryAt) > 0 && now >= num(s.nextRetryAt)) {
            s.dunningAttempt = num(s.dunningAttempt) + 1;
            const idx = num(s.dunningAttempt) - 1; // attempt 2 -> +3d, 3 -> +7d, 4 -> none
            s.nextRetryAt = idx < RETRY_DAYS.length ? num(s.pastDueSince) + RETRY_DAYS[idx] * DAY : 0;
            if (s.nextRetryAt && s.nextRetryAt <= now) s.nextRetryAt = now + DAY;
            counts.retries++;
            await dunningReminder(s, plan, null, now, counts, false);
            continue;
          }
        }
      } catch (e) {
        counts.errors++;
        try { s.lastError = str(e && e.message, 200); await saveSub(s); } catch {}
      }
    }
    return { ok: true, at: now, ...counts, ...honest() };
  }
  async function processSubs(opts) {
    const now = typeof opts === 'number' ? opts : (opts && num(opts.now) ? num(opts.now) : Date.now());
    if (B7 && typeof B7.withLock === 'function') {
      try { return await B7.withLock('subs:process', 60, () => processSubsInner(now), { waitMs: 0 }); }
      catch (e) { if (e && e.http === 409) return { ok: true, skipped: 'already running', at: now, ...honest() }; throw e; }
    }
    return processSubsInner(now);
  }

  /* ================= auth ================= */
  async function merchantAuth(req, B, q) {
    const headers = (req && req.headers) || {};
    const apiKey = str(headers['x-api-key'] || (B && (B.apiKey || B.api_key)) || (q && (q.apiKey || q.api_key)), 300);
    if (apiKey) {
      if (!C.apiAuth) fail(401, 'API key auth is not available; log in instead', 'API key দিয়ে ঢোকা যাচ্ছে না; লগইন করুন');
      const ak = await safe(() => C.apiAuth(apiKey), null);
      const uid = ak && (typeof ak === 'object' ? ak.uid : ak);
      if (!uid) fail(401, 'Invalid API key', 'API key সঠিক নয়');
      return String(uid);
    }
    try { return String(needUser(req)); } catch (e) {
      // Bearer token may be an API key instead of a session token.
      const auth = str(headers.authorization, 400);
      if (C.apiAuth && /^Bearer\s+/i.test(auth)) {
        const ak = await safe(() => C.apiAuth(auth.replace(/^Bearer\s+/i, '').trim()), null);
        const uid = ak && (typeof ak === 'object' ? ak.uid : ak);
        if (uid) return String(uid);
      }
      throw e;
    }
  }
  async function ownPlan(uid, id) {
    const p = await loadPlan(id);
    if (!p || p.deleted === '1' || String(p.uid) !== String(uid)) fail(404, 'Plan not found', 'প্ল্যান পাওয়া যায়নি');
    return p;
  }
  async function ownSub(uid, id) {
    const s = await loadSub(id);
    if (!s || String(s.uid) !== String(uid)) fail(404, 'Subscription not found', 'সাবস্ক্রিপশন পাওয়া যায়নি');
    return s;
  }
  function subResult(s, req, accessKey) {
    return {
      ok: true, id: s.id, subscription: pubSub(s, req), status: s.status,
      active: pubSub(s, req).active, checkoutUrl: s.checkoutUrl || '',
      nextBilling: num(s.nextBilling), accessKey: accessKey || undefined,
      manageUrl: manageUrlOf(s, req, accessKey), whatsappUrl: s.whatsappUrl || '',
      ...honest(),
    };
  }

  /* ================= router ================= */
  async function handle(seg, m, B, req, q) {
    B = B || {}; q = q || {};
    const a0 = seg[0], a1 = seg[1] || '', a2 = seg[2] || '', a3 = seg[3] || '';

    if (a0 === 'subs-public') {
      if (a1 === 'plan' && a2 && m === 'GET') {
        await throttle(req, 'subs-plan', 120);
        const plan = await loadPlan(a2);
        if (!plan || plan.deleted === '1' || plan.enabled === '0') fail(404, 'Plan not found', 'প্ল্যান পাওয়া যায়নি');
        const owner = await safe(() => R.hgetall('user:' + plan.uid), {}) || {};
        return { body: { ok: true, plan: pubPlanPublic(plan, req, owner.businessName || owner.name || ''), ...honest() } };
      }
      if (a1 === 'subscribe' && m === 'POST') {
        await throttle(req, 'subs-subscribe', 20);
        const plan = await loadPlan(B.planId || B.plan_id);
        if (!plan || plan.deleted === '1' || plan.enabled === '0') fail(404, 'Plan not found', 'প্ল্যান পাওয়া যায়নি');
        const { sub, accessKey } = await createSub(plan, validateCustomer(B), req);
        return { body: subResult(sub, req, accessKey) };
      }
      if (a1 === 'manage' && a2) {
        await throttle(req, 'subs-manage', 60);
        const sub = await loadSub(a2);
        const key = str(B.key || B.accessKey || q.key || q.accessKey, 200);
        if (!sub || !key || sha(key) !== sub.accessKeyHash) fail(404, 'Subscription not found or manage key is wrong', 'সাবস্ক্রিপশন পাওয়া যায়নি অথবা manage key সঠিক নয়');
        const plan = await loadPlan(sub.planId);
        if (!a3 && m === 'GET') {
          return { body: { ok: true, subscription: pubSub(sub, req), plan: plan ? pubPlanPublic(plan, req) : null, ...honest() } };
        }
        if (a3 === 'cancel' && m === 'POST') {
          await cancelSub(sub, plan, 'customer', 'customer_cancelled');
          return { body: subResult(sub, req) };
        }
        if (a3 === 'renew' && m === 'POST') {
          await renewSub(sub, plan, req);
          return { body: subResult(sub, req) };
        }
      }
      return null;
    }

    if (a0 !== 'subs') return null;
    const uid = await merchantAuth(req, B, q);

    if (!a1 && m === 'GET') {
      const plans = await merchantPlans(uid);
      const subs = await merchantSubs(uid);
      const byStatus = {};
      let estimatedMrr = 0;
      for (const s of subs) {
        byStatus[s.status] = (byStatus[s.status] || 0) + 1;
        if (isActiveStatus(s.status)) {
          estimatedMrr += s.interval === 'yearly' ? money(s.amount) / 12
            : s.interval === 'days' ? money(s.amount) * 30 / Math.max(1, num(s.intervalDays, 30))
            : money(s.amount);
        }
      }
      return { body: { ok: true, plans: plans.length, subscriptions: subs.length, byStatus,
        estimatedMrr: money(estimatedMrr),
        estimatedMrrNote: 'Estimate from active/trialing subscription amounts only; money is collected when customers pay the reminder link.',
        estimatedMrrNoteBn: 'শুধু active/trialing সাবস্ক্রিপশনের পরিমাণ থেকে হিসাব; টাকা আসবে কাস্টমার reminder link-এ পেমেন্ট করলে।',
        retryScheduleDays: RETRY_DAYS.slice(), ...honest() } };
    }

    if (a1 === 'plans') {
      if (m === 'GET' && !a2) {
        const plans = await merchantPlans(uid);
        const subs = await merchantSubs(uid);
        const counts = {};
        for (const s of subs) {
          counts[s.planId] = counts[s.planId] || { total: 0, active: 0 };
          counts[s.planId].total++;
          if (isActiveStatus(s.status)) counts[s.planId].active++;
        }
        return { body: { ok: true, plans: plans.map(p => pubPlan(p, req, counts[p.id] || { total: 0, active: 0 })), ...honest() } };
      }
      if (m === 'GET' && a2) {
        const plan = await ownPlan(uid, a2);
        return { body: { ok: true, plan: pubPlan(plan, req), ...honest() } };
      }
      if (m === 'POST' && !a2) {
        await throttle(req, 'subs-plans', 60);
        const act = str(B.act || B.action, 20).toLowerCase();
        if (act === 'delete' || act === 'remove') {
          const plan = await ownPlan(uid, B.id || B.planId);
          plan.deleted = '1'; plan.enabled = '0'; plan.updated = Date.now();
          await R.hset('subplan:' + plan.id, plan);
          await safe(() => R.zrem('user:' + uid + ':subplans', plan.id), null);
          await audit('subs-plan-delete', uid + ' ' + plan.id);
          return { body: { ok: true, deleted: true, id: plan.id, ...honest() } };
        }
        if (B.id || B.planId) { // update
          const plan = await ownPlan(uid, B.id || B.planId);
          Object.assign(plan, planFields(B, plan), { updated: Date.now() });
          await R.hset('subplan:' + plan.id, plan);
          await audit('subs-plan-update', uid + ' ' + plan.id);
          return { body: { ok: true, plan: pubPlan(plan, req), ...honest() } };
        }
        const now = Date.now();
        const plan = { id: 'plan_' + rand(6), uid: String(uid), ...planFields(B), deleted: '0', created: now, updated: now };
        await R.hset('subplan:' + plan.id, plan);
        await R.zadd('user:' + uid + ':subplans', now, plan.id);
        await audit('subs-plan-create', uid + ' ' + plan.id);
        return { body: { ok: true, plan: pubPlan(plan, req, { total: 0, active: 0 }), ...honest() } };
      }
      if (m === 'DELETE' && a2) {
        const plan = await ownPlan(uid, a2);
        plan.deleted = '1'; plan.enabled = '0'; plan.updated = Date.now();
        await R.hset('subplan:' + plan.id, plan);
        await safe(() => R.zrem('user:' + uid + ':subplans', plan.id), null);
        return { body: { ok: true, deleted: true, id: plan.id, ...honest() } };
      }
      return null;
    }

    if (a1 === 'subscriptions') {
      if (m === 'GET' && !a2) {
        let subs = await merchantSubs(uid);
        const status = str(q.status, 30).toLowerCase();
        const planId = cleanId(q.planId || q.plan_id);
        if (status) subs = subs.filter(s => s.status === status);
        if (planId) subs = subs.filter(s => s.planId === planId);
        return { body: { ok: true, subscriptions: subs.map(s => pubSub(s, req)), count: subs.length, ...honest() } };
      }
      if (m === 'GET' && a2 === 'status') {
        let sub = null;
        if (q.id || q.subscriptionId) {
          sub = await loadSub(q.id || q.subscriptionId);
          if (sub && String(sub.uid) !== String(uid)) sub = null;
        } else if (q.email && (q.planId || q.plan_id)) {
          const email = str(q.email, 120).toLowerCase();
          const planId = cleanId(q.planId || q.plan_id);
          const matches = (await merchantSubs(uid)).filter(s => s.planId === planId && String(s.customerEmail || '').toLowerCase() === email);
          sub = matches.find(s => isActiveStatus(s.status)) || matches[0] || null;
        } else {
          fail(422, 'Give id, or email + planId', 'id দিন, অথবা email + planId দিন');
        }
        if (!sub) return { body: { ok: true, active: false, status: 'none', nextBilling: 0, ...honest() } };
        const pub = pubSub(sub, req);
        return { body: { ok: true, active: pub.active, status: sub.status, nextBilling: num(sub.nextBilling),
          id: sub.id, subscriptionId: sub.id, planId: sub.planId, customerEmail: sub.customerEmail || '',
          checkoutUrl: sub.checkoutUrl || '', ...honest() } };
      }
      if (m === 'GET' && a2) {
        const sub = await ownSub(uid, a2);
        return { body: { ok: true, subscription: pubSub(sub, req), ...honest() } };
      }
      if (m === 'POST' && a2 === 'cancel') {
        const sub = await ownSub(uid, B.id || B.subscriptionId);
        await cancelSub(sub, await loadPlan(sub.planId), 'merchant', str(B.reason, 100) || 'merchant_cancelled');
        return { body: subResult(sub, req) };
      }
      if (m === 'POST' && a2 === 'renew') {
        const sub = await ownSub(uid, B.id || B.subscriptionId);
        await renewSub(sub, await loadPlan(sub.planId), req);
        return { body: subResult(sub, req) };
      }
      if (m === 'POST' && !a2) {
        await throttle(req, 'subs-create', 60);
        const act = str(B.act || B.action, 20).toLowerCase();
        if (act === 'cancel') {
          const sub = await ownSub(uid, B.id || B.subscriptionId);
          await cancelSub(sub, await loadPlan(sub.planId), 'merchant', str(B.reason, 100) || 'merchant_cancelled');
          return { body: subResult(sub, req) };
        }
        const plan = await ownPlan(uid, B.planId || B.plan_id);
        if (plan.enabled === '0') fail(422, 'This plan is disabled', 'এই প্ল্যানটি বন্ধ আছে');
        const { sub, accessKey } = await createSub(plan, validateCustomer(B), req);
        return { body: subResult(sub, req, accessKey) };
      }
      return null;
    }
    return null;
  }

  return { handle, processSubs, _internals: { addInterval, pubPlan, pubSub, RETRY_DAYS } };
};
