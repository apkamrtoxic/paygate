'use strict';
// OTP verification on/off paths, in-process (no server, no real secrets): node dev/test-otp.js
process.env.LOCAL_TEST = '1';
process.env.ADMIN_PASSWORD = 'test-admin-pass';
process.env.SESSION_SECRET = 'test-secret';
delete process.env.RESEND_API_KEY; delete process.env.EMAIL_FROM;
delete process.env.SMTP_HOST; delete process.env.SMTP_FROM; delete process.env.EMAIL_VERIFICATION;
const net = require('net');
const handler = require('../lib/core.js');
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
const reg = email => call('POST', '/api/register', { name: 'Shop ' + email, email, phone: '01700000000', pass: 'password123', pass2: 'password123', terms: true });
(async () => {
  // 1) No provider -> OTP off, register goes straight in
  let r = await call('GET', '/api/health');
  ok('health emailVerification=false, provider=false', r.j.emailVerification === false && r.j.emailProviderSet === false, r.j);
  r = await reg('a@test.com');
  ok('register direct: token + apiKey, no code', r.j.needsVerification === false && !!r.j.token && !!r.j.apiKey && !r.j.devCode, r.j);
  const tokA = r.j.token;
  r = await call('POST', '/api/login', { email: 'a@test.com', pass: 'password123' });
  ok('login immediate', !!r.j.token, r.j);
  r = await call('GET', '/api/me', null, { authorization: 'Bearer ' + tokA });
  ok('me verified=true + hasApiKey', r.j.user.verified === true && r.j.user.hasApiKey === true, r.j.user);
  r = await call('POST', '/api/forgot', { email: 'a@test.com' });
  ok('forgot no-provider: admin fallback BN wording', /অ্যাডমিন/.test(r.j.message_bn || '') && !!r.j.devToken, r.j);

  // 2) EMAIL_VERIFICATION=on -> old OTP flow intact
  process.env.EMAIL_VERIFICATION = 'on';
  r = await call('GET', '/api/health');
  ok('health emailVerification=true when forced on', r.j.emailVerification === true, r.j);
  r = await reg('b@test.com');
  ok('register on: needsVerification + devCode', r.j.needsVerification === true && !!r.j.devCode, r.j);
  const codeB = r.j.devCode;
  r = await call('POST', '/api/login', { email: 'b@test.com', pass: 'password123' });
  ok('login blocked unverified when on', r.status === 403 && r.j.code === 'EMAIL_NOT_VERIFIED', r.j);
  r = await call('POST', '/api/verify', { email: 'b@test.com', code: '000000' });
  ok('verify wrong code 401', r.status === 401, r.j);
  r = await call('POST', '/api/verify', { email: 'b@test.com', code: codeB });
  ok('verify ok: token + apiKey once', !!r.j.token && !!r.j.apiKey, r.j);

  // 3) Existing unverified user, then verification turns off -> not stuck
  r = await reg('c@test.com');
  ok('register c unverified while on', r.j.needsVerification === true, r.j);
  delete process.env.EMAIL_VERIFICATION; // no provider -> off again
  r = await call('POST', '/api/login', { email: 'c@test.com', pass: 'password123' });
  ok('existing unverified login works when off + first apiKey', !!r.j.token && !!r.j.apiKey, r.j);
  const tokC = r.j.token;
  r = await call('GET', '/api/me', null, { authorization: 'Bearer ' + tokC });
  ok('existing unverified now verified in me', r.j.user.verified === true && r.j.user.hasApiKey === true, r.j.user);
  r = await call('POST', '/api/payments', { amount: 100 }, { authorization: 'Bearer ' + tokC });
  ok('existing unverified can create payment when off', !!r.j.ref, r.j);

  // 4) EMAIL_VERIFICATION=off forces off even with provider env present
  process.env.RESEND_API_KEY = 'dummy'; process.env.EMAIL_FROM = 'MyPay <noreply@test.com>';
  process.env.EMAIL_VERIFICATION = 'off';
  r = await call('GET', '/api/health');
  ok('health provider=true but verification=false when forced off', r.j.emailProviderSet === true && r.j.emailVerification === false, r.j);
  r = await reg('d@test.com');
  ok('register direct when forced off', r.j.needsVerification === false && !!r.j.token && !!r.j.apiKey, r.j);
  delete process.env.RESEND_API_KEY; delete process.env.EMAIL_FROM; delete process.env.EMAIL_VERIFICATION;

  // 5) SMTP provider set -> verification auto-on + mail actually sent (fake local SMTP)
  let received = '';
  const smtp = net.createServer(sock => {
    let dataMode = false;
    sock.write('220 fake ESMTP\r\n');
    sock.on('data', chunk => {
      const text = chunk.toString(); received += text;
      if (dataMode) { if (text.includes('\r\n.\r\n') || text.endsWith('\r\n.')) { dataMode = false; sock.write('250 queued\r\n'); } return; }
      for (const line of text.split('\r\n').filter(Boolean)) {
        if (/^EHLO/i.test(line)) sock.write('250 fake\r\n');
        else if (/^AUTH/i.test(line)) sock.write('334 VXNlcm5hbWU6\r\n');
        else if (/^MAIL FROM/i.test(line) || /^RCPT TO/i.test(line)) sock.write('250 ok\r\n');
        else if (/^DATA/i.test(line)) { dataMode = true; sock.write('354 go\r\n'); }
        else if (/^QUIT/i.test(line)) sock.write('221 bye\r\n');
        else sock.write('334 UGFzc3dvcmQ6\r\n'); // AUTH LOGIN user/pass steps
      }
    });
  });
  await new Promise(res => smtp.listen(0, '127.0.0.1', res));
  process.env.SMTP_HOST = '127.0.0.1'; process.env.SMTP_PORT = String(smtp.address().port);
  process.env.SMTP_FROM = 'MyPay <noreply@test.com>'; process.env.SMTP_STARTTLS = 'off';
  r = await call('GET', '/api/health');
  ok('health SMTP provider -> verification on', r.j.emailProviderSet === true && r.j.emailVerification === true, r.j);
  r = await reg('e@test.com');
  ok('register SMTP: needsVerification + emailSent', r.j.needsVerification === true && r.j.emailSent === true && !!r.j.devCode, r.j);
  ok('fake SMTP received code mail', received.includes('verification code is ' + r.j.devCode), received.slice(0, 200));
  r = await call('POST', '/api/verify', { email: 'e@test.com', code: r.j.devCode });
  ok('verify SMTP user ok', !!r.j.token && !!r.j.apiKey, r.j);
  r = await call('POST', '/api/forgot', { email: 'e@test.com' });
  ok('forgot with provider: emailed wording', /sent to it/.test(r.j.message || ''), r.j);
  smtp.close();
  delete process.env.SMTP_HOST; delete process.env.SMTP_PORT; delete process.env.SMTP_FROM; delete process.env.SMTP_STARTTLS;

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
