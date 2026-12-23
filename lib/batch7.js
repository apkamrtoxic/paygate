'use strict';
/* Kryo Pay batch7 helpers: distributed lock + CAS/atomic hash updates,
   SSRF guard + safeFetch, on-chain crypto verification (public APIs, no keys),
   and a Redis-backed retry queue.
   Factory: module.exports = function (C) with C = { R, fail, parseJ, money, rand }
   (R = lib/redis.js; only R.cmd / R.pipe are used, so the LOCAL_TEST in-memory
   fake works — no EVAL is required: lock release tries EVAL on real Redis and
   falls back to GET-compare-DEL when EVAL is unsupported).
   Return-shape notes (core.js relies on these):
   - casHashField: updated record object (truthy, .ok === true) on success, false on mismatch.
   - assertPublicUrl / resolveAndCheck: { ok, reason, url?, addresses? } — never throw.
   - dueItems: payload fields spread onto the item (item.uid, item.url, item.to, ...),
     plus id/queue/attempts/status/nextAt and item.data / item.item = parsed payload.
   - markDone / markRetry accept (queue, id, ...) AND (id, queue, ...) — the
     existing hash decides which order was used; default is (queue, id). */
const crypto = require('crypto');
const dns = require('dns');
const net = require('net');
const { AsyncLocalStorage } = require('async_hooks');

module.exports = function (C) {
  C = C || {};
  const R = C.R;
  if (!R || typeof R.cmd !== 'function') throw new Error('batch7: C.R with cmd() is required');
  const fail = C.fail || ((c, en, bn) => { const e = new Error(en); e.http = c; e.bn = bn || en; throw e; });
  const parseJ = C.parseJ || ((v, d) => { try { const x = JSON.parse(v || ''); return x == null ? d : x; } catch { return d; } });
  const money = C.money || (v => Math.round(Number(v) * 100) / 100);
  const rand = C.rand || (n => crypto.randomBytes(n).toString('hex'));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const str = v => (v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)));
  const errMsg = e => String((e && e.message) || e || 'unknown error');

  const flat = obj => { const a = []; for (const [k, v] of Object.entries(obj || {})) a.push(k, str(v)); return a; };
  const objFromFlat = a => {
    if (!a) return null;
    if (!Array.isArray(a)) return a;
    if (!a.length) return null;
    const o = {}; for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1];
    return o;
  };
  async function hgetall(key) { return objFromFlat(await R.cmd('HGETALL', key)); }
  async function hset(key, obj) { const f = flat(obj); if (f.length) await R.cmd('HSET', key, ...f); }

  /* ================= distributed lock =================
     lock:batch7:<key> via SET NX EX + random token; spin-retry ~5s
     (opts.waitMs overrides), 409 on timeout. Release deletes only our own
     token: EVAL (atomic) on real Redis, GET-compare-DEL fallback.
     Re-entrant for the same key inside the same async context (composed
     helpers won't self-deadlock); nested different keys always work. */
  const als = new AsyncLocalStorage();
  let evalUnsupported = false;
  const RELEASE_LUA = "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end";
  async function releaseLock(lockKey, token) {
    if (!evalUnsupported) {
      try { await R.cmd('EVAL', RELEASE_LUA, 1, lockKey, token); return; }
      catch (e) { if (/unsupported|unknown command|eval/i.test(errMsg(e))) evalUnsupported = true; }
    }
    try {
      const cur = await R.cmd('GET', lockKey);
      if (cur === token) await R.cmd('DEL', lockKey);
    } catch { /* lock TTL will clean up */ }
  }
  async function withLock(key, ttlSec, fn, opts) {
    if (typeof ttlSec === 'function') { opts = fn; fn = ttlSec; ttlSec = 10; }
    ttlSec = Math.max(1, Math.min(300, Number(ttlSec) || 10));
    const lockKey = 'lock:batch7:' + String(key);
    const held = als.getStore();
    if (held && held.has(lockKey)) return fn(); // re-entrant, same async context
    const token = rand(16) + ':' + Date.now().toString(36);
    const waitMs = opts && opts.waitMs != null ? Math.max(0, Number(opts.waitMs) || 0) : 5000;
    const deadline = Date.now() + waitMs;
    let wait = 15;
    for (;;) {
      const got = await R.cmd('SET', lockKey, token, 'NX', 'EX', ttlSec);
      if (got === 'OK' || got === true) break;
      if (Date.now() >= deadline) {
        fail(409, 'Another operation is in progress. Please try again in a few seconds.',
          'আরেকটি কাজ চলছে। কয়েক সেকেন্ড পরে আবার চেষ্টা করুন।');
      }
      await sleep(Math.min(wait, 120) + Math.random() * 25);
      wait = Math.min(wait * 1.6, 120);
    }
    const store = new Map(held || []);
    store.set(lockKey, token);
    try { return await als.run(store, fn); }
    finally { await releaseLock(lockKey, token); }
  }
  // All hash helpers share one lock namespace per hash key, so CAS vs
  // balance-adjust vs capped-increment on the same hash cannot interleave.
  const hashLock = (key, fn) => withLock('hash:' + key, 10, fn);

  /* ================= atomic hash helpers (under lock) ================= */
  // expectedValues containing '' (or null/undefined) also matches a missing
  // field, and vice versa. Returns updated record (truthy) or false.
  async function casHashField(key, field, expectedValues, updates) {
    const expected = Array.isArray(expectedValues) ? expectedValues : [expectedValues];
    return hashLock(key, async () => {
      const rec = await hgetall(key);
      const cur = rec ? rec[field] : undefined;
      const match = expected.some(e => String(e == null ? '' : e) === String(cur == null ? '' : cur));
      if (!match) return false;
      const upd = {};
      for (const [k, v] of Object.entries(updates || {})) upd[k] = str(v);
      if (Object.keys(upd).length) await hset(key, upd);
      const record = { ...(rec || {}), ...upd };
      record.ok = true;
      return record;
    });
  }

  // Atomic add (missing field = 0). Fails 402 if result < opts.min (default 0)
  // unless opts.allowNegative. opts.updates = extra fields set in same HSET.
  // Returns the new balance (money-rounded number).
  async function adjustHashNumber(key, field, delta, opts) {
    opts = typeof opts === 'number' ? { min: opts } : (opts || {});
    const d = Number(delta);
    if (!isFinite(d)) fail(422, 'Amount is not a number', 'পরিমাণ সংখ্যা নয়');
    return hashLock(key, async () => {
      const rec = await hgetall(key);
      const raw = rec ? rec[field] : undefined;
      const cur = (raw == null || raw === '') ? 0 : Number(raw);
      if (!isFinite(cur)) fail(422, 'Stored value is not a number', 'সংরক্ষিত মান সংখ্যা নয়');
      const bal = money(cur + d);
      const min = opts.min == null ? 0 : Number(opts.min);
      if (!opts.allowNegative && bal < min) {
        fail(402, 'Insufficient balance', 'ব্যালেন্স যথেষ্ট নয়');
      }
      await hset(key, { ...(opts.updates || {}), [field]: String(bal) });
      return bal;
    });
  }

  // Increment by 1 unless max > 0 and used >= max. max <= 0 / null = unlimited.
  // Returns true if incremented, false if the cap was already reached.
  async function incrementCapped(key, field, max, updates) {
    const cap = Number(max);
    return hashLock(key, async () => {
      const rec = await hgetall(key);
      const raw = rec ? rec[field] : undefined;
      const used = (raw == null || raw === '') ? 0 : Number(raw);
      if (!isFinite(used)) fail(422, 'Stored value is not a number', 'সংরক্ষিত মান সংখ্যা নয়');
      if (isFinite(cap) && cap > 0 && used >= cap) return false;
      await hset(key, { ...(updates || {}), [field]: String(used + 1) });
      return true;
    });
  }

  /* ================= SSRF guard ================= */
  function ipv4Parts(ip) {
    const p = String(ip).split('.');
    if (p.length !== 4) return null;
    const n = p.map(x => (/^\d{1,3}$/.test(x) ? Number(x) : NaN));
    return n.some(x => !isFinite(x) || x > 255) ? null : n;
  }
  function isPrivateIpv4(p) {
    const [a, b, c] = p;
    return a === 0 || a === 10 || a === 127 ||              // this-host, private, loopback
      (a === 100 && b >= 64 && b <= 127) ||                 // 100.64/10 CGNAT
      (a === 169 && b === 254) ||                           // link-local (cloud metadata)
      (a === 172 && b >= 16 && b <= 31) ||                  // private
      (a === 192 && b === 168) ||                           // private
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||     // 192.0.0/24 special, 192.0.2/24 TEST-NET-1
      (a === 192 && b === 88 && c === 99) ||                // 6to4 relay (deprecated/reserved)
      (a === 198 && b === 51 && c === 100) ||               // TEST-NET-2
      (a === 198 && (b === 18 || b === 19)) ||              // benchmarking
      (a === 203 && b === 0 && c === 113) ||                // TEST-NET-3
      a >= 224;                                             // multicast + reserved + broadcast
  }
  function expandIpv6(ip) {
    let s = String(ip).toLowerCase().split('%')[0];
    if (s.includes('.')) { // embedded IPv4 tail, e.g. ::ffff:127.0.0.1
      const i = s.lastIndexOf(':');
      const v4 = ipv4Parts(s.slice(i + 1));
      if (!v4 || i < 0) return null;
      s = s.slice(0, i + 1) + ((v4[0] << 8) | v4[1]).toString(16) + ':' + ((v4[2] << 8) | v4[3]).toString(16);
    }
    const halves = s.split('::');
    if (halves.length > 2) return null;
    let groups;
    if (halves.length === 2) {
      const L = halves[0] ? halves[0].split(':') : [];
      const Rr = halves[1] ? halves[1].split(':') : [];
      if (L.length + Rr.length > 7) return null;
      groups = [...L, ...Array(8 - L.length - Rr.length).fill('0'), ...Rr];
    } else {
      groups = s.split(':');
      if (groups.length !== 8) return null;
    }
    const nums = groups.map(g => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
    return nums.some(x => !isFinite(x)) ? null : nums;
  }
  // True for private/reserved/loopback/link-local IP literals (v4 + v6,
  // incl. ::ffff:a.b.c.d mapped and 6to4/NAT64 embeddings). Non-IP strings
  // return false — callers gate with net.isIP / DNS results first.
  function isPrivateIp(ip) {
    if (ip == null) return false;
    let s = String(ip).trim().toLowerCase();
    if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
    s = s.split('%')[0];
    const kind = net.isIP(s);
    if (kind === 4) { const p = ipv4Parts(s); return p ? isPrivateIpv4(p) : true; }
    if (kind === 6) {
      const g = expandIpv6(s);
      if (!g) return true; // unparseable v6 literal: fail closed
      const embedded = [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255];
      if (g.every(x => x === 0)) return true;                                   // :: unspecified
      if (g.slice(0, 7).every(x => x === 0) && g[7] === 1) return true;        // ::1 loopback
      if (g.slice(0, 5).every(x => x === 0) && g[5] === 0xffff) return isPrivateIpv4(embedded); // v4-mapped
      if (g.slice(0, 6).every(x => x === 0)) return isPrivateIpv4(embedded);   // v4-compatible (deprecated)
      if (g[0] === 0x64 && g[1] === 0xff9b) return g[2] === 1 ? true : isPrivateIpv4(embedded); // NAT64
      if (g[0] === 0x100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // 100::/64 discard
      if (g[0] === 0x2001 && g[1] === 0xdb8) return true;                      // documentation
      if (g[0] === 0x2001 && g[1] === 0) return true;                          // Teredo 2001::/32
      if (g[0] === 0x2001 && ((g[1] & 0xfff0) === 0x10 || (g[1] & 0xfff0) === 0x20)) return true; // ORCHID
      if (g[0] === 0x2002) return isPrivateIpv4([g[1] >> 8, g[1] & 255, g[2] >> 8, g[2] & 255]); // 6to4
      if ((g[0] & 0xfe00) === 0xfc00) return true;                             // fc00::/7 unique-local
      if ((g[0] & 0xffc0) === 0xfe80) return true;                             // fe80::/10 link-local
      if ((g[0] & 0xff00) === 0xff00) return true;                             // multicast
      if (g[0] === 0x5f00) return true;                                        // SRv6 SIDs (reserved)
      return false;
    }
    // Non-standard IPv4 forms a direct caller might pass (URL parsing already
    // normalizes these in hostnames): single integer / hex.
    if (/^0x[0-9a-f]+$/.test(s) || /^\d+$/.test(s)) {
      const n = Number(s);
      if (isFinite(n) && n >= 0 && n <= 0xffffffff) {
        return isPrivateIpv4([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
      }
    }
    return false;
  }

  const ALLOWED_PORTS = [80, 443, 8080, 8443];
  const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.intranet', '.corp', '.lan', '.home.arpa', '.localdomain'];
  const hostOf = u => u.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');

  // Synchronous URL checks only (no DNS). Returns { ok, reason, url? }.
  // BATCH7_ALLOW_PRIVATE=1 bypasses private-host/port checks for local dev
  // (never set in production); protocol + embedded-credentials stay blocked.
  function assertPublicUrl(raw) {
    let u;
    try { u = new URL(String(raw || '')); } catch { return { ok: false, reason: 'Invalid URL' }; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, reason: 'Only http/https URLs are allowed' };
    if (u.username || u.password) return { ok: false, reason: 'URLs with embedded credentials are not allowed' };
    const host = hostOf(u);
    if (!host) return { ok: false, reason: 'URL has no host' };
    if (process.env.BATCH7_ALLOW_PRIVATE === '1') return { ok: true, reason: '', url: u, bypass: true };
    if (u.port && !ALLOWED_PORTS.includes(Number(u.port))) return { ok: false, reason: 'Port ' + u.port + ' is not allowed' };
    if (host === 'localhost' || BLOCKED_SUFFIXES.some(sfx => host.endsWith(sfx))) {
      return { ok: false, reason: 'Local/internal hostnames are not allowed' };
    }
    if (net.isIP(host)) {
      if (isPrivateIp(host)) return { ok: false, reason: 'Private/reserved IP addresses are not allowed' };
    } else if (!host.includes('.')) {
      return { ok: false, reason: 'Single-label hostnames are not allowed' };
    }
    return { ok: true, reason: '', url: u };
  }

  // assertPublicUrl + DNS: blocks if ANY resolved address is private.
  // LOCAL_TEST=1: DNS skipped for example.*/ *.test-style hosts, and a DNS
  // failure does not block (offline stubbed-fetch tests); a successful lookup
  // that returns a private IP still blocks. Note: fetch re-resolves, so a
  // fast-flipping DNS rebinding attack is narrowed, not fully pinned.
  async function resolveAndCheck(raw) {
    const chk = assertPublicUrl(raw);
    if (!chk.ok) return { ok: false, reason: chk.reason, addresses: [] };
    const u = chk.url;
    const host = hostOf(u);
    if (chk.bypass) return { ok: true, reason: '', url: u, addresses: [], bypass: true };
    if (net.isIP(host)) return { ok: true, reason: '', url: u, addresses: [host] };
    const localTest = process.env.LOCAL_TEST === '1';
    if (localTest && (/(^|\.)example\.(com|org|net)$/.test(host) || /\.(test|example|invalid)$/.test(host))) {
      return { ok: true, reason: '', url: u, addresses: [], dnsSkipped: true };
    }
    let addrs;
    try {
      addrs = await Promise.race([
        dns.promises.lookup(host, { all: true, verbatim: true }),
        sleep(5000).then(() => { throw new Error('DNS lookup timed out'); })
      ]);
    } catch (e) {
      if (localTest) return { ok: true, reason: '', url: u, addresses: [], dnsSkipped: true, detail: 'DNS failed in LOCAL_TEST: ' + errMsg(e) };
      return { ok: false, reason: 'DNS lookup failed for ' + host, addresses: [] };
    }
    const ips = (addrs || []).map(a => a && a.address).filter(Boolean);
    if (!ips.length) {
      if (localTest) return { ok: true, reason: '', url: u, addresses: [], dnsSkipped: true };
      return { ok: false, reason: 'DNS returned no addresses for ' + host, addresses: [] };
    }
    const bad = ips.find(ip => !net.isIP(ip) || isPrivateIp(ip));
    if (bad) return { ok: false, reason: 'Host resolves to a private/reserved IP (' + bad + ')', addresses: ips };
    return { ok: true, reason: '', url: u, addresses: ips };
  }

  function headersToObject(headers) {
    const out = {};
    if (!headers) return out;
    if (typeof headers.forEach === 'function' && typeof headers.get === 'function') {
      headers.forEach((v, k) => { out[k] = v; });
    } else if (Array.isArray(headers)) {
      for (const pair of headers) if (pair && pair.length >= 2) out[pair[0]] = pair[1];
    } else if (typeof headers === 'object') {
      Object.assign(out, headers);
    }
    return out;
  }
  const dropHeaders = (headers, names) => {
    const out = headersToObject(headers);
    for (const k of Object.keys(out)) if (names.includes(k.toLowerCase())) delete out[k];
    return out;
  };

  // SSRF-checked fetch: manual redirects (max 3, each Location re-checked),
  // total timeout budget across hops (opts.timeoutMs, default 8000).
  // Throws fail(422) on a blocked URL, fail(502) on too many redirects,
  // fail(504) on timeout. Uses global fetch at call time (stubbable in tests);
  // opts.fetch overrides the implementation.
  async function safeFetch(raw, opts) {
    opts = opts || {};
    const timeoutMs = Math.max(100, Number(opts.timeoutMs) || 8000);
    const maxRedirects = opts.maxRedirects == null ? 3 : Math.max(0, Number(opts.maxRedirects) || 0);
    const fetchImpl = opts.fetch || globalThis.fetch;
    if (typeof fetchImpl !== 'function') fail(502, 'fetch is not available', 'fetch পাওয়া যাচ্ছে না');
    let current = String(raw || '');
    let method = String(opts.method || 'GET').toUpperCase();
    let body = opts.body;
    let headers = opts.headers;
    const deadline = Date.now() + timeoutMs;
    for (let hop = 0; ; hop++) {
      const chk = await resolveAndCheck(current);
      if (!chk.ok) fail(422, 'Blocked URL: ' + chk.reason, 'URL অনুমোদিত নয়: ' + chk.reason);
      const remaining = deadline - Date.now();
      if (remaining <= 0) fail(504, 'Request timed out', 'অনুরোধের সময় শেষ হয়ে গেছে');
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), remaining);
      let onAbort = null;
      if (opts.signal) {
        if (opts.signal.aborted) ac.abort();
        else if (opts.signal.addEventListener) {
          onAbort = () => ac.abort();
          opts.signal.addEventListener('abort', onAbort, { once: true });
        }
      }
      let res;
      try {
        const init = { method, headers, redirect: 'manual', signal: ac.signal };
        if (body != null && method !== 'GET' && method !== 'HEAD') init.body = body;
        res = await fetchImpl(current, init);
      } catch (e) {
        if (ac.signal.aborted && !(opts.signal && opts.signal.aborted)) {
          fail(504, 'Request timed out', 'অনুরোধের সময় শেষ হয়ে গেছে');
        }
        throw e;
      } finally {
        clearTimeout(timer);
        if (onAbort && opts.signal.removeEventListener) opts.signal.removeEventListener('abort', onAbort);
      }
      const status = res && res.status;
      const loc = res && res.headers && (typeof res.headers.get === 'function'
        ? res.headers.get('location')
        : (res.headers.location || res.headers.Location));
      if ([301, 302, 303, 307, 308].includes(status) && loc) {
        if (hop >= maxRedirects) fail(502, 'Too many redirects', 'অনেক বেশি redirect হচ্ছে');
        try { if (res.body && typeof res.body.cancel === 'function') await res.body.cancel(); } catch { /* ignore */ }
        const next = new URL(loc, current);
        if (next.origin !== new URL(current).origin) {
          headers = dropHeaders(headers, ['authorization', 'cookie', 'proxy-authorization']);
        }
        if (status === 303 || ((status === 301 || status === 302) && method === 'POST')) {
          method = 'GET'; body = undefined;
          headers = dropHeaders(headers, ['content-type', 'content-length']);
        }
        current = next.toString();
        continue;
      }
      return res;
    }
  }

  /* ================= crypto on-chain verification =================
     Public APIs only, no keys. Supported: TRON (TRX + USDT-TRC20),
     BSC (BNB + USDT/USDC-BEP20), Ethereum (ETH + USDT/USDC-ERC20),
     Polygon (MATIC/POL + USDT/USDC). Everything else (Binance Pay UID,
     Bybit, Solana, Bitcoin, ...) returns status 'unsupported', auto:false —
     honest manual verification. Never throws.
     Env overrides (read at call time): TRON_API_BASE, BSC_RPC_URL,
     ETH_RPC_URL, POLYGON_RPC_URL. Optional TRONGRID_API_KEY header.
     Amount check: paid >= expected - max(0.01, 0.5% of expected);
     overpayment confirms (flagged overpaid:true in the result). */
  const TRON_USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'; // USDT TRC20, 6dp
  const EVM = {
    bsc: {
      rpcEnv: 'BSC_RPC_URL', rpc: 'https://bsc-dataseed.binance.org', native: 'BNB', label: 'BSC (BEP20)',
      tokens: {
        USDT: { contract: '0x55d398326f99059fF775485246999027B3197955', decimals: 18 },
        USDC: { contract: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', decimals: 18 }
      }
    },
    eth: {
      rpcEnv: 'ETH_RPC_URL', rpc: 'https://ethereum-rpc.publicnode.com', native: 'ETH', label: 'Ethereum (ERC20)',
      tokens: {
        USDT: { contract: '0xdAC17F958D2ee523a2206206994597C13D831ec7', decimals: 6 },
        USDC: { contract: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6 }
      }
    },
    polygon: {
      rpcEnv: 'POLYGON_RPC_URL', rpc: 'https://polygon-rpc.com', native: 'MATIC', label: 'Polygon',
      tokens: {
        USDT: { contract: '0xc2132D05D31c914a87C6611C10748AEB04B58e8F', decimals: 6 },
        USDC: { contract: '0x3c499c542cEF5E11b5E4cE1694ea26C2A5CC5fc4', decimals: 6 },
        'USDC.E': { contract: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174', decimals: 6 }
      }
    }
  };
  const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

  const txResult = (status, auto, detail, extra) =>
    ({ status, auto, detail, amount: null, to: null, from: null, confirmations: null, ...(extra || {}) });
  const amountTolerance = expected => Math.max(0.01, expected * 0.005);
  const amountOk = (amount, expected) => !(expected > 0) || amount >= expected - amountTolerance(expected);
  function unitsToNumber(rawBigInt, decimals) {
    const s = rawBigInt.toString().padStart(decimals + 1, '0');
    const whole = s.slice(0, s.length - decimals) || '0';
    const frac = decimals ? s.slice(s.length - decimals).replace(/0+$/, '') : '';
    return Number(frac ? whole + '.' + frac : whole);
  }
  async function fetchJson(url, init, timeoutMs) {
    const fetchImpl = globalThis.fetch;
    if (typeof fetchImpl !== 'function') throw new Error('fetch is not available');
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs || 8000);
    try {
      const res = await fetchImpl(url, { ...(init || {}), signal: ac.signal });
      let json = null;
      if (res && typeof res.json === 'function') { try { json = await res.json(); } catch { /* ignore */ } }
      else if (res && typeof res.text === 'function') { try { json = JSON.parse(await res.text()); } catch { /* ignore */ } }
      return { status: res && res.status, ok: !!(res && res.ok), json };
    } finally { clearTimeout(timer); }
  }
  function judgeTransfer(base, coin, label, amount, to, from, address, expected, confirmations, minConf) {
    const extra = { amount, to: to || null, from: from || null, confirmations };
    if (address && String(to || '').toLowerCase() !== String(address).toLowerCase()) {
      return txResult('mismatch', true,
        'Transfer recipient ' + (to || '(none)') + ' does not match the merchant address on ' + label + '.', extra);
    }
    if (!amountOk(amount, expected)) {
      return txResult('mismatch', true,
        'Transferred amount ' + amount + ' ' + coin + ' is less than expected ' + expected +
        ' ' + coin + ' (tolerance ' + amountTolerance(expected).toFixed(4) + ') on ' + label + '.', extra);
    }
    if (confirmations != null && confirmations < minConf) {
      return txResult('pending', true,
        'Transfer found on ' + label + ' but only ' + confirmations + ' confirmation(s); waiting for ' + minConf + '.', extra);
    }
    const overpaid = expected > 0 && amount > expected + amountTolerance(expected);
    return txResult('confirmed', true,
      'Confirmed on ' + label + ': ' + amount + ' ' + coin + ' to the merchant address' +
      (overpaid ? ' (overpaid, expected ' + expected + ')' : '') + '.',
      { ...extra, overpaid });
  }

  /* ----- TRON ----- */
  const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  function base58CheckEncode(payloadBuf) {
    const chk = crypto.createHash('sha256')
      .update(crypto.createHash('sha256').update(payloadBuf).digest()).digest().slice(0, 4);
    const buf = Buffer.concat([payloadBuf, chk]);
    let n = BigInt('0x' + buf.toString('hex'));
    let out = '';
    while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
    for (const b of buf) { if (b === 0) out = '1' + out; else break; }
    return out;
  }
  // Canonicalize a TRON address to base58 (T...) from base58 or 41-prefixed hex.
  function tronAddr(v) {
    if (!v) return '';
    const s = String(v).trim();
    if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s)) return s;
    const hex = s.replace(/^0x/i, '');
    if (/^[0-9a-fA-F]{42}$/.test(hex) && hex.slice(0, 2).toLowerCase() === '41') {
      return base58CheckEncode(Buffer.from(hex, 'hex'));
    }
    if (/^[0-9a-fA-F]{40}$/.test(hex)) return base58CheckEncode(Buffer.from('41' + hex, 'hex'));
    return s;
  }
  async function verifyTron(coin, txid, address, expected, minConf) {
    const label = 'TRON (TRC20)';
    const base = (process.env.TRON_API_BASE || 'https://api.trongrid.io').replace(/\/$/, '');
    const id = String(txid || '').trim().replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]{64}$/.test(id)) {
      return txResult('mismatch', true, 'Invalid TRON transaction ID format (expected 64 hex characters).', { to: address || null });
    }
    if (coin !== 'TRX' && coin !== 'USDT') {
      return txResult('unsupported', false,
        'Auto-verification for ' + coin + ' on TRON is not available; the merchant must verify this payment manually.',
        { to: address || null });
    }
    const headers = { Accept: 'application/json' };
    if (process.env.TRONGRID_API_KEY) headers['TRON-PRO-API-KEY'] = process.env.TRONGRID_API_KEY;
    let r;
    try { r = await fetchJson(base + '/v1/transactions/' + id, { headers }); }
    catch (e) { return txResult('error', true, 'TRON API unreachable: ' + errMsg(e), { to: address || null }); }
    if (r.status === 404) return txResult('not_found', true, 'Transaction not found on TRON yet.', { to: address || null });
    if (!r.ok) return txResult('error', true, 'TRON API returned HTTP ' + r.status + '.', { to: address || null });
    const tx = r.json && Array.isArray(r.json.data) && r.json.data[0];
    if (!tx) return txResult('not_found', true, 'Transaction not found on TRON yet.', { to: address || null });
    const ret = tx.ret && tx.ret[0] && tx.ret[0].contractRet;
    if (ret && ret !== 'SUCCESS') {
      return txResult('mismatch', true, 'Transaction failed on-chain (' + ret + ') on TRON.', { to: address || null });
    }
    if (!tx.blockNumber) {
      return txResult('pending', true, 'Transaction is not yet included in a TRON block.', { to: address || null });
    }
    let confirmations = null;
    try {
      const nb = await fetchJson(base + '/wallet/getnowblock', {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{}'
      }, 5000);
      const now = nb.json && nb.json.block_header && nb.json.block_header.raw_data && nb.json.block_header.raw_data.number;
      if (now) confirmations = Math.max(0, Number(now) - Number(tx.blockNumber) + 1);
    } catch { /* confirmations stay null; block inclusion is enough */ }

    const contracts = (tx.raw_data && tx.raw_data.contract) || [];
    if (coin === 'TRX') {
      const c = contracts.find(x => x.type === 'TransferContract');
      if (!c) return txResult('mismatch', true, 'This TRON transaction is not a native TRX transfer.', { to: address || null, confirmations });
      const v = (c.parameter && c.parameter.value) || {};
      const amount = unitsToNumber(BigInt(Math.trunc(Number(v.amount) || 0)), 6);
      return judgeTransfer(null, coin, label, amount, tronAddr(v.to_address), tronAddr(v.owner_address),
        address ? tronAddr(address) : '', expected, confirmations, minConf);
    }
    // USDT TRC20: Transfer events on the USDT contract, with a
    // TriggerSmartContract calldata decode as fallback.
    let transfers = [];
    try {
      const ev = await fetchJson(base + '/v1/transactions/' + id + '/events', { headers });
      const rows = (ev.json && Array.isArray(ev.json.data)) ? ev.json.data : [];
      transfers = rows
        .filter(x => x.event_name === 'Transfer' && tronAddr(x.contract_address) === TRON_USDT && x.result)
        .map(x => ({
          from: tronAddr(x.result.from), to: tronAddr(x.result.to),
          raw: BigInt(String(x.result.value == null ? '0' : x.result.value))
        }));
    } catch { /* fall through to calldata decode */ }
    if (!transfers.length) {
      for (const c of contracts) {
        if (c.type !== 'TriggerSmartContract') continue;
        const v = (c.parameter && c.parameter.value) || {};
        if (tronAddr(v.contract_address) !== TRON_USDT) continue;
        const data = String(v.data || '').replace(/^0x/i, '');
        try {
          if (data.startsWith('a9059cbb') && data.length >= 8 + 128) { // transfer(address,uint256)
            transfers.push({
              from: tronAddr(v.owner_address),
              to: tronAddr('41' + data.slice(8, 8 + 64).slice(-40)),
              raw: BigInt('0x' + data.slice(8 + 64, 8 + 128))
            });
          } else if (data.startsWith('23b872dd') && data.length >= 8 + 192) { // transferFrom(from,to,uint256)
            transfers.push({
              from: tronAddr('41' + data.slice(8, 8 + 64).slice(-40)),
              to: tronAddr('41' + data.slice(8 + 64, 8 + 128).slice(-40)),
              raw: BigInt('0x' + data.slice(8 + 128, 8 + 192))
            });
          }
        } catch { /* ignore undecodable calldata */ }
      }
    }
    if (!transfers.length) {
      return txResult('mismatch', true, 'No USDT (TRC20) transfer found in this TRON transaction.', { to: address || null, confirmations });
    }
    const want = address ? tronAddr(address) : '';
    const matching = want ? transfers.filter(t => t.to === want) : transfers;
    const chosen = matching.length ? matching : transfers;
    const amount = unitsToNumber(chosen.reduce((s, t) => s + t.raw, 0n), 6);
    return judgeTransfer(null, coin, label, amount, chosen[0].to, chosen[0].from,
      want, expected, confirmations, minConf);
  }

  /* ----- EVM chains (BSC / Ethereum / Polygon) ----- */
  async function verifyEvm(chainKey, coin, txid, address, expected, minConf) {
    const cfg = EVM[chainKey];
    const rpcUrl = process.env[cfg.rpcEnv] || cfg.rpc;
    let id = String(txid || '').trim();
    if (/^[0-9a-fA-F]{64}$/.test(id)) id = '0x' + id;
    if (!/^0x[0-9a-fA-F]{64}$/.test(id)) {
      return txResult('mismatch', true, 'Invalid transaction hash format for ' + cfg.label + ' (expected 0x + 64 hex characters).', { to: address || null });
    }
    const isNative = coin === cfg.native || (chainKey === 'polygon' && coin === 'POL');
    const token = cfg.tokens[coin];
    if (!isNative && !token) {
      return txResult('unsupported', false,
        'Auto-verification for ' + coin + ' on ' + cfg.label + ' is not available; the merchant must verify this payment manually.',
        { to: address || null });
    }
    if (address && !/^0x[0-9a-fA-F]{40}$/.test(address)) {
      return txResult('mismatch', true, 'Merchant address format is not valid for ' + cfg.label + '.', { to: address });
    }
    let rpcId = 0;
    async function rpc(method, params) {
      const r = await fetchJson(rpcUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params })
      });
      if (!r.ok) throw new Error('RPC HTTP ' + r.status);
      if (r.json && r.json.error) throw new Error((r.json.error && r.json.error.message) || 'RPC error');
      return r.json ? r.json.result : null;
    }
    let tx, receipt;
    try {
      tx = await rpc('eth_getTransactionByHash', [id]);
      receipt = await rpc('eth_getTransactionReceipt', [id]);
    } catch (e) {
      return txResult('error', true, cfg.label + ' RPC error: ' + errMsg(e), { to: address || null });
    }
    if (!tx && !receipt) return txResult('not_found', true, 'Transaction not found on ' + cfg.label + ' yet.', { to: address || null });
    if (!receipt) {
      const extra = { to: (tx && tx.to) || address || null, from: (tx && tx.from) || null };
      if (isNative && tx && tx.value) {
        try { extra.amount = unitsToNumber(BigInt(tx.value), 18); } catch { /* ignore */ }
      }
      return txResult('pending', true, 'Transaction is pending on ' + cfg.label + ' (no receipt yet).', extra);
    }
    if (receipt.status === '0x0') {
      return txResult('mismatch', true, 'Transaction failed on-chain on ' + cfg.label + '.', { to: address || null });
    }
    let confirmations = null;
    try {
      const latest = await rpc('eth_blockNumber', []);
      if (latest && receipt.blockNumber) {
        confirmations = Math.max(0, parseInt(latest, 16) - parseInt(receipt.blockNumber, 16) + 1);
      }
    } catch { /* confirmations stay null */ }

    if (isNative) {
      let amount = 0;
      try { amount = unitsToNumber(BigInt((tx && tx.value) || '0x0'), 18); } catch { /* amount 0 */ }
      return judgeTransfer(null, coin, cfg.label, amount, (tx && tx.to) || '', (tx && tx.from) || '',
        address, expected, confirmations, minConf);
    }
    const logs = (receipt.logs || []).filter(l =>
      String(l.address || '').toLowerCase() === token.contract.toLowerCase() &&
      Array.isArray(l.topics) && String(l.topics[0] || '').toLowerCase() === TRANSFER_TOPIC &&
      l.topics.length >= 3);
    if (!logs.length) {
      return txResult('mismatch', true, 'No ' + coin + ' transfer found in this ' + cfg.label + ' transaction.', { to: address || null, confirmations });
    }
    const topicAddr = t => '0x' + String(t).slice(-40).toLowerCase();
    const transfers = logs.map(l => {
      let raw = 0n;
      try { raw = BigInt(l.data && l.data !== '0x' ? l.data : '0x0'); } catch { /* raw 0 */ }
      return { from: topicAddr(l.topics[1]), to: topicAddr(l.topics[2]), raw };
    });
    const want = address ? address.toLowerCase() : '';
    const matching = want ? transfers.filter(t => t.to === want) : transfers;
    const chosen = matching.length ? matching : transfers;
    const amount = unitsToNumber(chosen.reduce((s, t) => s + t.raw, 0n), token.decimals);
    return judgeTransfer(null, coin, cfg.label, amount, chosen[0].to, chosen[0].from,
      want, expected, confirmations, minConf);
  }

  function normNetwork(network, coin) {
    const n = String(network || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
    if (['tron', 'trc20', 'trx'].includes(n)) return 'tron';
    if (['bsc', 'bep20', 'bnbsmartchain', 'binancesmartchain', 'bnbchain'].includes(n)) return 'bsc';
    if (['eth', 'ethereum', 'erc20', 'ethereummainnet'].includes(n)) return 'eth';
    if (['polygon', 'matic', 'polygonpos', 'pol'].includes(n)) return 'polygon';
    if (!n && coin === 'TRX') return 'tron';
    if (!n && coin === 'BNB') return 'bsc';
    if (!n && (coin === 'MATIC' || coin === 'POL')) return 'polygon';
    return '';
  }

  // { network, coin, txid, address, expectedAmount, minConfirmations? }
  // -> { status, auto, detail, amount, to, from, confirmations, coin, network, txid, expectedAmount }
  async function verifyCryptoTx(input) {
    try {
      input = input || {};
      const coin = String(input.coin || 'USDT').trim().toUpperCase();
      const networkRaw = String(input.network || '').trim();
      const txid = String(input.txid || input.txHash || input.hash || '').trim();
      const address = String(input.address || '').trim();
      const expected = Number(input.expectedAmount) || 0;
      const minConf = Math.max(1, Number(input.minConfirmations) || 1);
      const chain = normNetwork(networkRaw, coin);
      if (!chain) {
        return {
          ...txResult('unsupported', false,
            'Auto-verification is not available for ' + (networkRaw || 'this network') +
            '; the merchant must verify this payment manually.', { to: address || null }),
          coin, network: networkRaw, txid, expectedAmount: expected || null
        };
      }
      const r = chain === 'tron'
        ? await verifyTron(coin, txid, address, expected, minConf)
        : await verifyEvm(chain, coin, txid, address, expected, minConf);
      return { ...r, coin, network: chain, txid, expectedAmount: expected || null };
    } catch (e) {
      return txResult('error', true, 'Auto-verification error: ' + errMsg(e));
    }
  }

  /* ================= retry queue =================
     Hash b7q:<queue>:<id> { id, queue, payload(JSON), status, attempts,
     createdAt, nextAt, lastError } + zset b7q:<queue>:all scored by nextAt.
     Backoff after failures 1..5: 1, 5, 15, 60, 240 minutes (5 retries);
     the next failure marks the item dead. markRetry's attempts argument is
     the failure count including this failure (core passes item.attempts + 1);
     stored attempts never move backwards. */
  const BACKOFF_MINUTES = [1, 5, 15, 60, 240];
  const qKey = (q, id) => 'b7q:' + q + ':' + id;
  const qAll = q => 'b7q:' + q + ':all';

  async function enqueue(queue, item, delayMs) {
    const q = String(queue || '').trim();
    if (!q) fail(422, 'Queue name is required', 'Queue-এর নাম লাগবে');
    const data = (item && typeof item === 'object') ? item : { value: item };
    // Caller-supplied id makes re-enqueue an overwrite/reschedule of that item.
    const id = (data.id != null && String(data.id) !== '')
      ? String(data.id)
      : Date.now().toString(36) + rand(6);
    const now = Date.now();
    const nextAt = now + Math.max(0, Number(delayMs) || 0);
    const hash = {
      id, queue: q, payload: JSON.stringify(data), status: 'pending',
      attempts: '0', createdAt: String(now), nextAt: String(nextAt), lastError: ''
    };
    if (typeof R.pipe === 'function') {
      await R.pipe([['HSET', qKey(q, id), ...flat(hash)], ['ZADD', qAll(q), nextAt, id]]);
    } else {
      await hset(qKey(q, id), hash);
      await R.cmd('ZADD', qAll(q), nextAt, id);
    }
    return { id, queue: q, nextAt, status: 'pending' };
  }

  function queueItemView(q, id, rec) {
    let data = parseJ(rec.payload, {});
    if (!data || typeof data !== 'object' || Array.isArray(data)) data = { value: data };
    return {
      ...data,
      id: String(id), queue: q,
      attempts: Number(rec.attempts || 0),
      status: rec.status || 'pending',
      nextAt: Number(rec.nextAt || 0),
      createdAt: Number(rec.createdAt || 0),
      lastError: rec.lastError || '',
      item: data, data,
      payload: data.payload !== undefined ? data.payload : data
    };
  }

  // Due items (nextAt <= now), earliest first. Third arg: now (ms) or
  // { now, claim }. claim:true atomically marks items 'processing' (5-minute
  // lease, then they become due again) so overlapping cron runs don't
  // double-process; default off — handlers should still be idempotent.
  async function dueItems(queue, limit, opts) {
    const q = String(queue || '').trim();
    const lim = Math.max(1, Math.min(200, Number(limit) || 50));
    const now = typeof opts === 'number' ? opts : ((opts && opts.now) || Date.now());
    const claim = !!(opts && opts.claim);
    // ZRANGE by score order (fake Redis has no BYSCORE): earliest first, so
    // every due item sits within the first `lim` live members; fetch extra
    // to step over orphans / not-yet-due / dead entries.
    const fetchN = Math.min(500, lim * 3 + 10);
    const ids = (await R.cmd('ZRANGE', qAll(q), 0, fetchN - 1)) || [];
    let recs;
    if (typeof R.pipe === 'function' && ids.length) {
      recs = (await R.pipe(ids.map(id => ['HGETALL', qKey(q, id)]))).map(objFromFlat);
    } else {
      recs = [];
      for (const id of ids) recs.push(await hgetall(qKey(q, id)));
    }
    const out = [];
    for (let i = 0; i < ids.length && out.length < lim; i++) {
      const id = ids[i];
      const rec = recs[i];
      if (!rec) { try { await R.cmd('ZREM', qAll(q), id); } catch { /* orphan cleanup */ } continue; }
      const status = rec.status || 'pending';
      const staleClaim = status === 'processing' && now - Number(rec.claimedAt || 0) > 5 * 60e3;
      if (status !== 'pending' && status !== 'retry' && !staleClaim) continue;
      if (Number(rec.nextAt || 0) > now) continue;
      if (claim) {
        const won = await withLock('b7q:' + q + ':' + id, 10, async () => {
          const fresh = await hgetall(qKey(q, id));
          if (!fresh) return false;
          const st = fresh.status || 'pending';
          const stale = st === 'processing' && now - Number(fresh.claimedAt || 0) > 5 * 60e3;
          if ((st !== 'pending' && st !== 'retry' && !stale) || Number(fresh.nextAt || 0) > now) return false;
          await hset(qKey(q, id), { status: 'processing', claimedAt: String(now) });
          return true;
        });
        if (!won) continue;
        rec.status = 'processing';
        rec.claimedAt = String(now);
      }
      out.push(queueItemView(q, id, rec));
    }
    return out;
  }

  // Accept both (queue, id) [core.js] and (id, queue) [spec]: whichever
  // order finds an existing hash wins; default (queue, id).
  async function resolveQueueId(a, b) {
    const first = await hgetall(qKey(a, b));
    if (first) return { queue: String(a), id: String(b), rec: first };
    const second = await hgetall(qKey(b, a));
    if (second) return { queue: String(b), id: String(a), rec: second };
    return { queue: String(a), id: String(b), rec: null };
  }

  async function markDone(a, b) {
    const { queue, id, rec } = await resolveQueueId(a, b);
    if (rec) await hset(qKey(queue, id), { status: 'done', doneAt: String(Date.now()), lastError: '' });
    await R.cmd('ZREM', qAll(queue), id);
    if (rec) { try { await R.cmd('EXPIRE', qKey(queue, id), 7 * 86400); } catch { /* audit copy only */ } }
    return !!rec;
  }

  async function markRetry(a, b, attempts, err) {
    const { queue, id, rec } = await resolveQueueId(a, b);
    if (!rec) {
      try { await R.cmd('ZREM', qAll(queue), id); } catch { /* ignore */ }
      return { ok: false, status: 'missing', queue, id, attempts: Number(attempts) || 0, nextAt: null };
    }
    const stored = Number(rec.attempts || 0);
    const passed = attempts == null ? stored + 1 : Number(attempts);
    const n = Math.max(isFinite(passed) ? passed : stored + 1, stored + 1);
    const lastError = errMsg(err).slice(0, 500);
    if (n > BACKOFF_MINUTES.length) {
      await hset(qKey(queue, id), {
        status: 'dead', attempts: String(n), lastError, deadAt: String(Date.now())
      });
      await R.cmd('ZREM', qAll(queue), id);
      try { await R.cmd('EXPIRE', qKey(queue, id), 30 * 86400); } catch { /* audit copy only */ }
      return { ok: true, status: 'dead', queue, id, attempts: n, nextAt: null };
    }
    const delayMinutes = BACKOFF_MINUTES[n - 1];
    const nextAt = Date.now() + delayMinutes * 60000;
    await hset(qKey(queue, id), {
      status: 'retry', attempts: String(n), lastError, nextAt: String(nextAt)
    });
    await R.cmd('ZADD', qAll(queue), nextAt, id);
    return { ok: true, status: 'retry', queue, id, attempts: n, nextAt, delayMinutes };
  }

  async function getQueueItem(queue, id) {
    const rec = await hgetall(qKey(String(queue || '').trim(), String(id)));
    return rec ? queueItemView(String(queue || '').trim(), String(id), rec) : null;
  }

  return {
    withLock, casHashField, adjustHashNumber, incrementCapped,
    isPrivateIp, assertPublicUrl, checkPublicUrl: assertPublicUrl,
    resolveAndCheck, safeFetch, verifyCryptoTx,
    enqueue, dueItems, markDone, markRetry, getQueueItem,
    BACKOFF_MINUTES
  };
};
