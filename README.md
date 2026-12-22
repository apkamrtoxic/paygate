# Kryo Pay — Vercel + Upstash Redis সংস্করণ

ব্যাকএন্ড: Vercel serverless (Node.js)  ·  ডাটাবেস: Upstash Redis  ·  UI: স্ট্যাটিক HTML/JS (বাংলা + English)

## ১. Upstash Redis বানান (ফ্রি)
1. upstash.com এ অ্যাকাউন্ট খুলে একটি Redis ডাটাবেস বানান।
2. "REST API" অংশ থেকে **UPSTASH_REDIS_REST_URL** ও **UPSTASH_REDIS_REST_TOKEN** কপি করুন।

## ২. Vercel এ ডিপ্লয় করুন
1. এই ফোল্ডারটি GitHub রিপোতে রাখুন, Vercel এ "Import Project" করুন (Framework: Other)। অথবা `vercel` CLI দিয়ে ডিপ্লয় করুন।
2. Project Settings > Environment Variables এ এগুলো দিন:

| নাম | মান |
|---|---|
| UPSTASH_REDIS_REST_URL | Upstash থেকে পাওয়া URL |
| UPSTASH_REDIS_REST_TOKEN | Upstash থেকে পাওয়া token |
| SESSION_SECRET | লম্বা র‍্যান্ডম লেখা (লগইন টোকেন সাইন করতে) |
| ADMIN_PASSWORD | আপনার অ্যাডমিন পাসওয়ার্ড |
| WEBHOOK_SECRET | লম্বা র‍্যান্ডম লেখা (webhook সাইন করতে) |
| SITE_NAME | (ঐচ্ছিক) সাইটের নাম |
| ALLOWED_ORIGIN | (ঐচ্ছিক) UI অন্য ডোমেইনে থাকলে সেই ডোমেইন, যেমন https://yoursite.infinityfreeapp.com |
| FRONTEND_URL | (ঐচ্ছিক) UI অন্য ডোমেইনে থাকলে সেই URL, চেকআউট লিংক বানাতে লাগে |

3. ডিপ্লয় হলে আপনার Vercel URL খুলুন, রেজিস্টার করুন। `/#/admin` এ অ্যাডমিন পাসওয়ার্ড দিয়ে ঢুকে "মাধ্যম সেটিংস" থেকে নম্বর ও আপনার Bangla QR বসান।

## ৩. UI InfinityFree-তে রাখতে চাইলে
1. `public/` ফোল্ডারের সব ফাইল InfinityFree-র `htdocs`-এ আপলোড করুন (এতে PHP লাগে না)।
2. `public/config.js` এ লিখুন: `window.PG_API = 'https://your-project.vercel.app';`
3. Vercel এ `ALLOWED_ORIGIN` ও `FRONTEND_URL` আপনার InfinityFree ডোমেইনে সেট করুন।
SMS অ্যাপ, মার্চেন্ট API ও webhook সবসময় সরাসরি Vercel URL ব্যবহার করবে (InfinityFree এগুলো আটকে দেয়)।

## ৪. SMS অ্যাপ
আগের Pay SMS অ্যাপই চলবে। অ্যাপে সাইটের URL হিসেবে **Vercel URL** (ড্যাশবোর্ডে দেখানো URL) ও ডিভাইসের API key বসান। পাথ (`/api/device_connect.php`, `/api/device_sms.php`) একই রাখা আছে।

## ৫. মার্চেন্ট API
- `POST /api/create` (Header `X-API-Key`, Body `amount`, `callback_url`) → `ref`, `checkout_url`
- `GET /api/status?ref=REF` (Header `X-API-Key`)
- webhook: পেমেন্ট শেষ হলে `callback_url` এ POST, `X-Signature` = HMAC-SHA256(body, WEBHOOK_SECRET)

## ৬. ব্যাকআপ ও অন্য হোস্টে সরানো
- অ্যাডমিন > মাধ্যম সেটিংস > "ব্যাকআপ নামান" — সব ডাটা JSON ফাইলে (পাসওয়ার্ড বাদে) নামে। QR/লোগো ছবি ব্যাকআপে নেই, সেগুলো নিজে রেখে দিন।
- কোড সাধারণ Node.js ফাংশন (`lib/core.js`)। Upstash আলাদা সার্ভিস, তাই হোস্ট বদলালে ডাটা একই থাকে।
- ফ্রি Vercel Hobby প্ল্যান ব্যক্তিগত/অবাণিজ্যিক ব্যবহারের জন্য। অন্যের টাকা নিয়ে আয় শুরু করলে Pro বা বাণিজ্যিক ব্যবহারে অনুমোদিত হোস্টে যান।

## ৭. লোকাল পরীক্ষা
`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `SESSION_SECRET`, `ADMIN_PASSWORD` সেট করে `node dev/server.js` চালান, তারপর http://localhost:3000 খুলুন।

## ফোল্ডার
- `api/[...slug].js` — Vercel ফাংশনের প্রবেশপথ
- `lib/core.js` — সব ব্যাকএন্ড লজিক  ·  `lib/redis.js` — Upstash REST ক্লায়েন্ট  ·  `lib/sms.js` — SMS পড়ার নিয়ম
- `public/` — UI (index.html, app.js, style.css, config.js, assets)
- `dev/` — লোকাল সার্ভার ও টেস্ট

## ৮. কনফার্ম পেজের ডিজাইন
- মোট ১০টি ডিজাইন: রসিদ, সবুজ হিরো, মিনিমাল, ডার্ক প্রিমিয়াম, টাইমলাইন, টিকিট, অরোরা গ্লাস, বোল্ড পোস্টার, পেস্টেল পার্টি, ব্যাংক অ্যাপ।
- প্রতিটি মার্চেন্ট ড্যাশবোর্ডের "কনফার্ম পেজের ডিজাইন" কার্ডে এক বা একাধিক ডিজাইন বাছাই করে। বাছাই সঙ্গে সঙ্গে সার্ভারে (Redis-এ) সেভ হয়, তাই যেকোনো ডিভাইসে একই থাকে।
  - **একটি বাছলে:** সব পেমেন্টে সেই একটিই আসে।
  - **একাধিক বাছলে:** প্রতিটি *সফল* পেমেন্টে ক্রমানুসারে পরের ডিজাইন আসে (যেমন ১ → ৪ → ৬ → ১ → ...)। কার্ডে ক্রম নম্বর ও "পরেরটি" চিহ্ন দেখায়।
  - "সব বাছুন" ও "শুধু একটি রাখুন" বাটন আছে। কমপক্ষে একটি রাখতেই হয়। ডিফল্ট: ৩ নম্বর (মিনিমাল)।
- পেমেন্ট সফল হওয়ার মুহূর্তে তার ডিজাইন ঠিক হয়ে পেমেন্টের সাথে সেভ থাকে। তাই গ্রাহক পেজ রিফ্রেশ করলেও একই ডিজাইন দেখে, আর মার্চেন্ট পরে বাছাই বদলালে পুরোনো পেমেন্টের ডিজাইন বদলায় না।
- গ্রাহক বাংলা বা English-এ দেখে, সাথে "রসিদ" বাটন (রসিদের PNG ছবি নামে)।
- মার্চেন্ট API-তে `return_url` দিলে ডিজাইনের "সম্পন্ন" বাটন গ্রাহককে সেই URL-এ পাঠায়।
- নতুন ডিজাইন যোগ করতে চাইলে `public/designs.js` ও `public/designs.css`-এ নতুন `d11` যোগ করে `IDS` (designs.js) এবং `DESIGN_RE`, `DESIGN_ORDER` (lib/core.js) বাড়ান।

## ৯. মার্কেটিং ওয়েবসাইট (নতুন)
- `public/` এখন পুরো ওয়েবসাইট: `index.html` (হোম), `services.html`, `solutions.html`, `pricing.html`, `about.html`, `faq.html`, `contact.html`। অ্যাপটি `app.html`-এ (রেজিস্টার/লগইন/ড্যাশবোর্ড/চেকআউট)।
- নাম, যোগাযোগের তথ্য ও মূল্যের প্ল্যান `public/site-config.js` ফাইলে। প্রকাশের আগে নমুনা তথ্য বদলান।
- মার্চেন্ট API-র `checkout_url` এখন `.../app.html#/c/REF`।
