'use strict';
// টাকার SMS পড়ার নিয়ম। কোম্পানির SMS-এর ভাষা বদলালে এখানে নিয়ম বদলান।
function parseSms(text) {
  const o = { amount: null, sender: '', trx: '', ok: false };
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!/receiv|cash\s*-?\s*in|credited|পেয়েছেন|জমা/iu.test(t)) return o;
  let m = t.match(/(?:Tk\.?|BDT|৳)\s*([\d,]+(?:\.\d+)?)/iu); if (m) o.amount = parseFloat(m[1].replace(/,/g, ''));
  m = t.match(/(?:\+?88)?[\s-]?(01[3-9][\d\-\s]{7,11}\d)/u); if (m) o.sender = m[1].replace(/\D/g, '').slice(0, 11);
  m = t.match(/(?:Trx\s*ID|Txn\s*ID|TrxId|TxnId|Transaction\s*ID)\s*[:\-]?\s*([A-Z0-9]{6,20})/i); if (m) o.trx = m[1].toUpperCase();
  o.ok = o.amount > 0 && o.sender.length >= 10;
  return o;
}
const last10 = n => String(n || '').replace(/\D/g, '').slice(-10);
module.exports = { parseSms, last10 };
