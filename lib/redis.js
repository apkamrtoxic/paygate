'use strict';
// Upstash Redis REST client — সব ধরনের env নাম সাপোর্ট করে:
// UPSTASH_REDIS_REST_URL/TOKEN, KV_REST_API_URL/TOKEN (Vercel KV/Upstash integration),
// REDIS_REST_URL/TOKEN, আর REDIS_URL (rediss://default:TOKEN@host:6379 থেকে REST বের করে)
// LOCAL_TEST=1 হলে in-memory fake Redis (শুধু লোকাল টেস্টের জন্য, production-এ কখনো নয়)
const ENV = process.env;
function restCreds() {
  let url = ENV.UPSTASH_REDIS_REST_URL || ENV.KV_REST_API_URL || ENV.REDIS_REST_URL || ENV.UPSTASH_REDIS_URL || '';
  let token = ENV.UPSTASH_REDIS_REST_TOKEN || ENV.KV_REST_API_TOKEN || ENV.REDIS_REST_TOKEN || ENV.UPSTASH_REDIS_TOKEN || '';
  if ((!url || !token) && ENV.REDIS_URL) {
    try {
      const u = new URL(ENV.REDIS_URL);
      if (/^rediss?:$/.test(u.protocol)) { url = url || ('https://' + u.hostname); token = token || decodeURIComponent(u.password || ''); }
      else if (/^https?:$/.test(u.protocol)) { url = url || ENV.REDIS_URL; }
    } catch (e) { /* ignore */ }
  }
  return { url: String(url || '').replace(/\/$/, ''), token: String(token || '') };
}
const configured = () => { const c = restCreds(); return !!(c.url && c.token); };
function dbErr(en, bn) { const e = new Error(en); e.code = 'DB_NOT_CONFIGURED'; e.http = 503; e.bn = bn; return e; }
async function call(path, body) {
  const c = restCreds();
  if (!c.url) throw dbErr('Database is not configured: set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL + KV_REST_API_TOKEN) in Vercel Environment Variables, then redeploy.', 'ডাটাবেস সেট করা হয়নি: Vercel Environment Variables-এ UPSTASH_REDIS_REST_URL ও UPSTASH_REDIS_REST_TOKEN (অথবা KV_REST_API_URL ও KV_REST_API_TOKEN) বসিয়ে আবার deploy করুন।');
  if (!c.token) throw dbErr('Database token is missing: set UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_TOKEN) in Vercel Environment Variables, then redeploy.', 'ডাটাবেস টোকেন নেই: Vercel-এ UPSTASH_REDIS_REST_TOKEN (অথবা KV_REST_API_TOKEN) বসিয়ে আবার deploy করুন।');
  let r;
  try { r = await fetch(c.url + path, { method: 'POST', headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch (e) { throw dbErr('Could not reach the database (Redis). Check the Redis URL/token in Vercel Environment Variables.', 'ডাটাবেসে (Redis) পৌঁছানো যাচ্ছে না। Vercel Environment Variables-এ Redis URL/token ঠিক আছে কিনা দেখুন।'); }
  let j = {}; try { j = await r.json(); } catch (e) { /* ignore */ }
  if (!r.ok) throw dbErr('Database error: ' + ((j && j.error) || ('HTTP ' + r.status)) + '. Check the Redis token in Vercel Environment Variables.', 'ডাটাবেসে সমস্যা: ' + ((j && j.error) || ('HTTP ' + r.status)) + '। Vercel-এ Redis token ঠিক আছে কিনা দেখুন।');
  return j;
}
async function cmdReal(...a) { const j = await call('', a.map(String)); if (j.error) throw new Error(j.error); return j.result; }
async function pipeReal(list) { const j = await call('/pipeline', list.map(c => c.map(String))); return j.map(x => { if (x.error) throw new Error(x.error); return x.result; }); }
const mem = { str: new Map(), hash: new Map(), set: new Map(), zset: new Map(), list: new Map(), exp: new Map() };
function alive(k) { const e = mem.exp.get(k); if (e && e < Date.now()) { mem.str.delete(k); mem.hash.delete(k); mem.set.delete(k); mem.zset.delete(k); mem.list.delete(k); mem.exp.delete(k); return false; } return true; }
function cmdMem(...a) {
  const c = String(a[0]).toUpperCase(), k = String(a[1] == null ? '' : a[1]);
  if (k) alive(k);
  switch (c) {
    case 'GET': return mem.str.has(k) ? mem.str.get(k) : null;
    case 'SET': {
      const nx = a.some(x => String(x).toUpperCase() === 'NX');
      if (nx && mem.str.has(k)) return null;
      mem.str.set(k, String(a[2]));
      const exi = a.findIndex(x => String(x).toUpperCase() === 'EX'); if (exi > -1) mem.exp.set(k, Date.now() + Number(a[exi + 1]) * 1000);
      return 'OK';
    }
    case 'DEL': { let n = 0; a.slice(1).forEach(x => { x = String(x); const d = mem.str.delete(x) || mem.hash.delete(x) || mem.set.delete(x) || mem.zset.delete(x) || mem.list.delete(x); if (d) n++; }); return n; }
    case 'INCR': { const n = Number(mem.str.get(k) || 0) + 1; mem.str.set(k, String(n)); return n; }
    case 'EXPIRE': mem.exp.set(k, Date.now() + Number(a[2]) * 1000); return 1;
    case 'SADD': { if (!mem.set.has(k)) mem.set.set(k, new Set()); let n = 0; a.slice(2).forEach(v => { v = String(v); if (!mem.set.get(k).has(v)) { mem.set.get(k).add(v); n++; } }); return n; }
    case 'SREM': { let n = 0; if (mem.set.has(k)) a.slice(2).forEach(v => { if (mem.set.get(k).delete(String(v))) n++; }); return n; }
    case 'SMEMBERS': return mem.set.has(k) ? [...mem.set.get(k)] : [];
    case 'HSET': { if (!mem.hash.has(k)) mem.hash.set(k, new Map()); for (let i = 2; i + 1 < a.length; i += 2) mem.hash.get(k).set(String(a[i]), String(a[i + 1] == null ? '' : a[i + 1])); return 1; }
    case 'HGET': return mem.hash.has(k) && mem.hash.get(k).has(String(a[2])) ? mem.hash.get(k).get(String(a[2])) : null;
    case 'HGETALL': { if (!mem.hash.has(k)) return []; const o = []; mem.hash.get(k).forEach((v, f) => o.push(f, v)); return o; }
    case 'HDEL': { let n = 0; if (mem.hash.has(k)) a.slice(2).forEach(f => { if (mem.hash.get(k).delete(String(f))) n++; }); return n; }
    case 'ZADD': { if (!mem.zset.has(k)) mem.zset.set(k, new Map()); mem.zset.get(k).set(String(a[3]), Number(a[2])); return 1; }
    case 'ZREM': { let n=0; if(mem.zset.has(k)) a.slice(2).forEach(v=>{ if(mem.zset.get(k).delete(String(v))) n++; }); return n; }
    case 'ZCARD': return mem.zset.has(k) ? mem.zset.get(k).size : 0;
    case 'ZREVRANGE': case 'ZRANGE': {
      if (!mem.zset.has(k)) return [];
      let arr = [...mem.zset.get(k).entries()].sort((x, y) => x[1] - y[1]).map(x => x[0]);
      if (c === 'ZREVRANGE') arr.reverse();
      let s = Number(a[2]), e = Number(a[3]); if (e < 0) e = arr.length + e;
      return arr.slice(s, e + 1);
    }
    case 'LPUSH': { if (!mem.list.has(k)) mem.list.set(k, []); mem.list.get(k).unshift(String(a[2])); return mem.list.get(k).length; }
    case 'LTRIM': { if (mem.list.has(k)) mem.list.set(k, mem.list.get(k).slice(Number(a[2]), Number(a[3]) + 1)); return 'OK'; }
    case 'LRANGE': { if (!mem.list.has(k)) return []; let e = Number(a[3]); if (e < 0) e = mem.list.get(k).length + e; return mem.list.get(k).slice(Number(a[2]), e + 1); }
    default: throw new Error('LOCAL_TEST fake redis: unsupported command ' + c);
  }
}
const local = () => ENV.LOCAL_TEST === '1';
async function cmd(...a) { return local() ? cmdMem(...a) : cmdReal(...a); }
async function pipe(list) { return local() ? list.map(c => cmdMem(...c)) : pipeReal(list); }
const toObj = a => { if (!a || !a.length) return null; const o = {}; for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1]; return o; };
module.exports = {
  cmd, pipe, configured, restCreds,
  get: k => cmd('GET', k), set: (k, v, ...x) => cmd('SET', k, v, ...x), del: (...k) => cmd('DEL', ...k),
  incr: k => cmd('INCR', k), sadd: (k, ...v) => cmd('SADD', k, ...v), srem: (k, ...v) => cmd('SREM', k, ...v), smembers: k => cmd('SMEMBERS', k),
  hgetall: async k => toObj(await cmd('HGETALL', k)),
  hset: (k, o) => cmd('HSET', k, ...Object.entries(o).flatMap(([a, b]) => [a, b == null ? '' : b])),
  hget: (k, f) => cmd('HGET', k, f),
  hgetallMany: async keys => keys.length ? (await pipe(keys.map(k => ['HGETALL', k]))).map(toObj) : [],
  zadd: (k, s, m) => cmd('ZADD', k, s, m), zrem: (k, ...v) => cmd('ZREM', k, ...v), zrevrange: (k, a, b) => cmd('ZREVRANGE', k, a, b), zrange: (k, a, b) => cmd('ZRANGE', k, a, b),
  lpush: (k, v) => cmd('LPUSH', k, v), ltrim: (k, a, b) => cmd('LTRIM', k, a, b), lrange: (k, a, b) => cmd('LRANGE', k, a, b),
  expire: (k, s) => cmd('EXPIRE', k, s), toObj
};
