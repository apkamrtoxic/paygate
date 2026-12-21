// শুধু লোকাল টেস্টের জন্য: আসল Redis কে Upstash REST এর মতো করে দেখায়
const http = require('http'); const { createClient } = require('redis');
(async () => {
  const c = createClient({ url: 'redis://127.0.0.1:6380' }); await c.connect();
  http.createServer(async (req, res) => {
    let b = ''; for await (const x of req) b += x;
    try {
      const j = JSON.parse(b); res.setHeader('Content-Type', 'application/json');
      if (req.url.startsWith('/pipeline')) { const out = []; for (const cmd of j) { try { out.push({ result: await c.sendCommand(cmd) }); } catch (e) { out.push({ error: e.message }); } } res.end(JSON.stringify(out)); }
      else { try { res.end(JSON.stringify({ result: await c.sendCommand(j) })); } catch (e) { res.end(JSON.stringify({ error: e.message })); } }
    } catch (e) { res.statusCode = 400; res.end('{"error":"bad"}'); }
  }).listen(8079, '127.0.0.1', () => console.log('bridge up'));
})();
