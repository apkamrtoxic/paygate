'use strict';
// SMS sender (masking name / number) matching, in-process: node dev/test-senders.js
process.env.LOCAL_TEST = '1';
process.env.ADMIN_PASSWORD = 'test-admin-pass';
process.env.SESSION_SECRET = 'test-secret';
delete process.env.RESEND_API_KEY; delete process.env.EMAIL_FROM;
delete process.env.SMTP_HOST; delete process.env.SMTP_FROM; delete process.env.EMAIL_VERIFICATION;
const handler = require('../lib/core.js');
const { normalizeSmsSenders, senderAllowed } = handler;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function call(method, path, body, headers) {
  const req = { method, url: path, headers: headers || {}, body: body || {} };
  let status = 200, out = '';
  const res = { setHeader() {}, set statusCode(v) { status = v; }, get statusCode() { return status; }, end(d) { out = d || ''; } };
  await handler(req, res);
  let j = {}; try { j = JSON.parse(out); } catch (e) { /* ignore */ }
  return { status, j };
}
(async () => {
  // unit: normalization + migration of old formats
  ok('old number array migrates', JSON.stringify(normalizeSmsSenders(['01712345678'])) === JSON.stringify([{ name: '', number: '01712345678' }]));
  ok('structured rows kept', normalizeSmsSenders([{ name: 'bKash', number: '16247' }])[0].name === 'bKash');
  ok('name,number string parsed', normalizeSmsSenders('Nagad, 16167')[0].number === '16167');
  ok('empty rows dropped + dedupe', normalizeSmsSenders([{ name: '', number: '' }, { name: 'bKash' }, { name: 'BKASH' }]).length === 1);
  // unit: matching
  ok('masking name match (case/space)', senderAllowed([{ name: 'bKash' }], 'BKASH '));
  ok('masking variant OK Wallet', senderAllowed([{ name: 'OK Wallet' }], 'OKWallet'));
  ok('number match +880 vs 0', senderAllowed([{ number: '+8801712345678' }], '01712345678'));
  ok('short code match', senderAllowed([{ name: 'City Bank', number: '16247' }], '16247'));
  ok('name OR number either matches', senderAllowed([{ name: 'bKash', number: '16247' }], '16247'));
  ok('non-match rejected', !senderAllowed([{ name: 'bKash' }], 'Nagad'));
  ok('non-match number rejected', !senderAllowed([{ number: '01712345678' }], '01899999999'));
  ok('no senders set = accept all', senderAllowed([], 'Anything'));
  ok('unknown from = accept (old behaviour)', senderAllowed([{ name: 'bKash' }], ''));

  // integration: settings save + webhook filter
  let r = await call('POST', '/api/register', { name: 'Sender Shop', email: 's@test.com', phone: '01700000000', pass: 'password123', pass2: 'password123', terms: true });
  const H = { authorization: 'Bearer ' + r.j.token };
  r = await call('POST', '/api/settings', { smsSenders: [{ name: 'bKash', number: '' }, { name: 'City Bank', number: '16247' }] }, H);
  ok('settings smsSenders save', r.j.ok, r);
  r = await call('GET', '/api/me', null, H);
  ok('me returns smsSenders + derived smsNumbers', r.j.settings.smsSenders.length === 2 && r.j.settings.smsNumbers.includes('16247'), r.j.settings);
  r = await call('POST', '/api/devices', { name: 'Phone' }, H);
  const devKey = r.j.apiKey;
  const sms = (from, trx) => call('POST', '/api/sms/webhook', { from, message: 'You have received Tk 100.00 from 01999999999. TrxID ' + trx + '. Balance Tk 500' }, { 'x-device-key': devKey });
  r = await sms('BKASH', 'TRXNAME001'); ok('webhook masking name accepted', r.j.stored === true, r.j);
  r = await sms('16247', 'TRXNUM0001'); ok('webhook sender number accepted', r.j.stored === true, r.j);
  r = await sms('Nagad', 'TRXBAD0001'); ok('webhook non-matching sender ignored', r.j.ignored === true, r.j);
  // old-format save still works
  r = await call('POST', '/api/settings', { smsNumbers: ['01712345678'] }, H);
  r = await call('GET', '/api/me', null, H);
  ok('old smsNumbers save migrates to rows', r.j.settings.smsSenders.length === 1 && r.j.settings.smsSenders[0].number === '01712345678', r.j.settings);
  r = await sms('+8801712345678', 'TRXOLD0001'); ok('webhook old number (+880) accepted', r.j.stored === true, r.j);
  // clearing senders accepts all again
  await call('POST', '/api/settings', { smsSenders: [] }, H);
  r = await sms('AnyBank', 'TRXANY0001'); ok('cleared list accepts all', r.j.stored === true, r.j);

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
