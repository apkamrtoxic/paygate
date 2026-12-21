'use strict';
// Upstash Redis REST client (কোনো npm প্যাকেজ লাগে না)
const URL_ = () => (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const TOKEN = () => process.env.UPSTASH_REDIS_REST_TOKEN || '';
async function call(path, body) {
  if (!URL_()) throw new Error('UPSTASH_REDIS_REST_URL is not set');
  const r = await fetch(URL_() + path, { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok && j && j.error) throw new Error(j.error);
  return j;
}
async function cmd(...a) { const j = await call('', a.map(String)); if (j.error) throw new Error(j.error); return j.result; }
async function pipe(list) { const j = await call('/pipeline', list.map(c => c.map(String))); return j.map(x => { if (x.error) throw new Error(x.error); return x.result; }); }
const toObj = a => { if (!a || !a.length) return null; const o = {}; for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1]; return o; };
module.exports = {
  cmd, pipe,
  get: k => cmd('GET', k), set: (k, v, ...x) => cmd('SET', k, v, ...x), del: (...k) => cmd('DEL', ...k),
  incr: k => cmd('INCR', k), sadd: (k, ...v) => cmd('SADD', k, ...v), srem: (k, ...v) => cmd('SREM', k, ...v), smembers: k => cmd('SMEMBERS', k),
  hgetall: async k => toObj(await cmd('HGETALL', k)),
  hset: (k, o) => cmd('HSET', k, ...Object.entries(o).flatMap(([a, b]) => [a, b == null ? '' : b])),
  hget: (k, f) => cmd('HGET', k, f),
  hgetallMany: async keys => keys.length ? (await pipe(keys.map(k => ['HGETALL', k]))).map(toObj) : [],
  zadd: (k, s, m) => cmd('ZADD', k, s, m), zrevrange: (k, a, b) => cmd('ZREVRANGE', k, a, b), zrange: (k, a, b) => cmd('ZRANGE', k, a, b),
  lpush: (k, v) => cmd('LPUSH', k, v), ltrim: (k, a, b) => cmd('LTRIM', k, a, b), lrange: (k, a, b) => cmd('LRANGE', k, a, b),
  expire: (k, s) => cmd('EXPIRE', k, s), toObj
};
