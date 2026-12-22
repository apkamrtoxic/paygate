'use strict';
// Liquid Glass + admin/user new features: live, impersonate, bulk, flags, fraud,
// schedule, health, auto-backup, activity, notif prefs, export center, playground, themes
const fs = require('fs'), path = require('path');
const B = 'http://localhost:' + (process.env.PORT || 3475); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); const txt = await r.text(); let j = {}; try { j = JSON.parse(txt); } catch {} return { status: r.status, j, txt }; }
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login (password only)', !!r.j.token, r.j);

  r = await req('POST', '/api/register', { name: 'Glass Shop', email: 'glass' + rnd + '@test.bd', phone: '01712345678', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r.j);
  const uid = r.j.user ? r.j.user.id : null;
  r = await req('GET', '/api/me', null, H);
  ok('me has flags/prefs/themes', !!r.j.featureFlags && r.j.notifPrefs !== undefined && Array.isArray(r.j.savedThemes), { f: r.j.featureFlags });
  let myId = uid || (r.j.user && r.j.user.id);
  if (!myId) { const ov = await req('GET', '/api/admin/overview', null, AH); const me2 = (ov.j.users || []).find(u => /glass/.test(u.email)); myId = me2 && me2.id; }

  // playground create + verify
  r = await req('POST', '/api/playground', { action: 'create', amount: 250 }, H);
  ok('playground create', !!r.j.ref && /#\/c\//.test(r.j.checkout_url || ''), r.j);
  const pref = r.j.ref;
  r = await req('POST', '/api/playground', { action: 'status', ref: pref }, H);
  ok('playground status', r.j.ref === pref && r.j.paid === false, r.j);

  // activity feed
  r = await req('GET', '/api/activity', null, H);
  ok('activity feed has payment', (r.j.activity || []).some(x => x.kind === 'payment' && x.ref === pref), r.j.activity);

  // notif prefs
  r = await req('POST', '/api/notif-prefs', { prefs: { payment: false, plan: true } }, H);
  ok('notif prefs save', r.j.prefs.payment === false && r.j.prefs.plan === true, r.j);
  r = await req('GET', '/api/notif-prefs', null, H);
  ok('notif prefs read', r.j.prefs.payment === false, r.j);

  // themes CRUD
  r = await req('POST', '/api/themes', { name: 'My Glass', design: 'd3', color: '#0ea5e9', dark: true }, H);
  ok('theme save', (r.j.themes || []).length === 1 && r.j.themes[0].design === 'd3', r.j);
  const tid = r.j.themes[0].id;
  r = await req('POST', '/api/themes', { deleteId: tid }, H);
  ok('theme delete', (r.j.themes || []).length === 0, r.j);

  // export center CSVs
  for (const type of ['payments', 'invoices', 'customers', 'wallet']) {
    r = await req('GET', '/api/export-center?type=' + type, null, H);
    ok('export ' + type + ' csv', r.status === 200 && r.txt.includes(','), r.txt.slice(0, 80));
  }

  // admin live / health
  r = await req('GET', '/api/admin/live', null, AH);
  ok('admin live stats', r.j.users >= 1 && r.j.today && Array.isArray(r.j.recent), { u: r.j.users });
  r = await req('GET', '/api/admin/health-check', null, AH);
  ok('admin health', r.j.database && r.j.counts && r.j.env.adminPasswordSet === true, r.j);

  // impersonate-view: read ok, write blocked
  r = await req('POST', '/api/admin/impersonate', { id: myId }, AH);
  ok('impersonate token', !!r.j.token && r.j.viewOnly === true, r.j);
  const VH = { Authorization: 'Bearer ' + r.j.token };
  r = await req('GET', '/api/me', null, VH);
  ok('impersonate view me', r.status === 200, r.j);
  r = await req('POST', '/api/settings', { businessName: 'Hacked' }, VH);
  ok('impersonate write blocked', r.status === 403, r.j);

  // bulk notify + trial
  r = await req('POST', '/api/admin/bulk', { ids: [myId], action: 'notify', title: 'Hi', titleBn: 'হাই', message: 'test' }, AH);
  ok('bulk notify', r.j.done === 1, r.j);
  r = await req('POST', '/api/admin/bulk', { ids: [myId], action: 'trial', days: 2 }, AH);
  ok('bulk trial', r.j.done === 1, r.j);
  r = await req('POST', '/api/admin/bulk', { ids: [], action: 'notify' }, AH);
  ok('bulk empty rejected', r.status === 422, r.j);

  // feature flags
  r = await req('POST', '/api/admin/flags', { flags: { estore: false } }, AH);
  ok('flags set', r.j.flags.estore === false && r.j.flags.crypto === true, r.j);
  r = await req('GET', '/api/config');
  ok('config exposes flags', r.j.featureFlags && r.j.featureFlags.estore === false, r.j.featureFlags);
  await req('POST', '/api/admin/flags', { flags: { estore: true } }, AH);

  // announcement + maintenance schedule
  const past = Date.now() - 7200e3, pastEnd = Date.now() - 3600e3;
  await req('POST', '/api/admin/settings', { announcement: 'Scheduled hello', announcementEn: 'Scheduled hello', announcementStart: past, announcementEnd: pastEnd }, AH);
  r = await req('GET', '/api/config');
  ok('announcement hidden outside window', !r.j.announcement, { a: r.j.announcement });
  await req('POST', '/api/admin/settings', { announcementStart: past, announcementEnd: Date.now() + 3600e3 }, AH);
  r = await req('GET', '/api/config');
  ok('announcement live inside window', r.j.announcement === 'Scheduled hello', { a: r.j.announcement });
  await req('POST', '/api/admin/settings', { announcement: '', announcementEn: '', announcementStart: '', announcementEnd: '', maintenanceStart: past, maintenanceEnd: Date.now() + 3600e3 }, AH);
  r = await req('GET', '/api/config');
  ok('maintenance scheduled on', r.j.maintenance === true, { m: r.j.maintenance });
  r = await req('POST', '/api/payments', { amount: 100 }, H);
  ok('maintenance blocks payment create', r.status === 503, r.j);
  await req('POST', '/api/admin/settings', { maintenanceStart: '', maintenanceEnd: '' }, AH);
  r = await req('GET', '/api/config');
  ok('maintenance off after clear', r.j.maintenance === false, { m: r.j.maintenance });

  // fraud rules: max amount block + blocked sender
  r = await req('POST', '/api/admin/fraud', { rules: { largeAmount: 1000, maxAmount: 500, velocityCount: 0, velocityWindowMin: 60, blockedSenders: '01999999999' } }, AH);
  ok('fraud rules save', r.j.rules.maxAmount === 500, r.j);
  r = await req('POST', '/api/payments', { amount: 600 }, H);
  ok('fraud max amount blocked', r.status === 422, r.j);
  r = await req('POST', '/api/payments', { amount: 100 }, H);
  ok('normal payment still works', !!r.j.ref, r.j);
  const ref2 = r.j.ref;
  await req('POST', '/api/settings', { wallets: { bkash: { number: '01712345678', type: 'Personal' } } }, H);
  await req('POST', '/api/payment/method', { ref: ref2, method: 'bkash' });
  r = await req('POST', '/api/payment/submit', { ref: ref2, sender: '01999999999', trx: 'ABC123XYZ9' });
  ok('blocked sender rejected', r.status === 403, r.j);
  r = await req('GET', '/api/admin/fraud', null, AH);
  ok('suspicious logged', (r.j.suspicious || []).some(x => x.type === 'blocked-sender' || x.type === 'over-max'), r.j.suspicious);
  await req('POST', '/api/admin/fraud', { rules: { largeAmount: 50000, maxAmount: 0, velocityCount: 0, velocityWindowMin: 60, blockedSenders: '' } }, AH);

  // auto backup
  r = await req('POST', '/api/admin/backup-auto', { days: 7, force: true }, AH);
  ok('backup-auto force', !!r.j.id && r.j.counts.users >= 1, r.j);
  r = await req('GET', '/api/admin/backups', null, AH);
  ok('backups list', (r.j.backups || []).length >= 1 && r.j.autoBackupDays === 7, r.j);
  r = await req('POST', '/api/admin/backup-auto', {}, AH);
  ok('backup-auto skipped when not due', r.j.skipped === true, r.j);
  await req('POST', '/api/admin/backup-auto', { days: 0 }, AH);

  // static glass markers
  const pub = path.join(__dirname, '..', 'public');
  const glass = fs.readFileSync(path.join(pub, 'glass.css'), 'utf8');
  ok('glass.css blur+aurora+seg+switch', /backdrop-filter:blur\(2/.test(glass) && /radial-gradient/.test(glass) && /\.seg \.thumb/.test(glass) && /\.sw input:checked/.test(glass));
  const app = fs.readFileSync(path.join(pub, 'app.js'), 'utf8');
  ok('app.js cmdk+quick+sections', /openCmdk/.test(app) && /qa-grid/.test(app) && /secAdminControl/.test(app) && /secPlayground/.test(app));
  const html = fs.readFileSync(path.join(pub, 'app.html'), 'utf8') + fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
  ok('glass.css linked app+site', (html.match(/glass\.css/g) || []).length === 2);
  ok('Kryo Pay name kept, no MyPay in app.js', /Kryo Pay/.test(app) && !/MyPay/.test(app));

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
