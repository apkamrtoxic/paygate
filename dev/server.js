// লোকাল ডেভেলপমেন্ট সার্ভার: node dev/server.js  (UPSTASH_REDIS_REST_URL/TOKEN সেট থাকতে হবে)
const http = require('http'), fs = require('fs'), path = require('path'); const handler = require('../lib/core.js');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.apk': 'application/vnd.android.package-archive' };
http.createServer((req, res) => {
  if (req.url.startsWith('/api')) return handler(req, res);
  let p = path.join(__dirname, '..', 'public', decodeURIComponent(req.url.split('?')[0])); if (p.endsWith(path.sep)) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { res.statusCode = 404; return res.end('Not found'); } res.setHeader('Content-Type', mime[path.extname(p)] || 'application/octet-stream'); res.end(d); });
}).listen(process.env.PORT || 3000, () => console.log('dev server on', process.env.PORT || 3000));
