Kryo Pay — Site name update (2026-12-23)
================================================================================
সাইটের নাম এখন Kryo Pay: হোমপেজ, অ্যাপ, ডকস, চেকআউট, ব্রাউজার টাইটেল,
লোগো wordmark ও WooCommerce প্লাগইনে Kryo Pay দেখাবে। Admin > সাইট সেটিংস
থেকে নাম বদলানো যাবে; খালি রাখলে Kryo Pay-ই থাকবে। Redeploy দুটোই
(Vercel + InfinityFree), env বদলাতে হবে না।

Kryo Pay — Final bd1b-gap update (2026-12-22 রাত)
================================================================================
1) সাপোর্ট টিকিট: ইউজার ড্যাশবোর্ড "সাপোর্ট টিকিট" থেকে বিষয়/বিভাগ/অগ্রাধিকার/
   বার্তা দিয়ে টিকিট খুলতে পারবে; অ্যাডমিন "সাপোর্ট টিকিট" ট্যাব থেকে উত্তর দিলে
   অবস্থা Replied হবে, ইউজার উত্তর দেখতে পাবে, আবার উত্তর/বন্ধ করতে পারবে।
2) ফি: প্রতি মাধ্যমে শতকরা % অথবা নির্দিষ্ট ৳ (flat) — Settings ও Admin
   মাধ্যম সেটিংস দুই জায়গাতেই; ফি কে দেবে (গ্রাহক/মার্চেন্ট) আগের মতোই।
3) ইনভয়েস: গ্রাহকের ঠিকানা ও শেষ তারিখ (due date) বসানো যায়; তারিখ পেরিয়ে
   বকেয়া থাকলে অবস্থা Overdue দেখাবে (তবু পেমেন্ট করা যাবে)। পাবলিক ইনভয়েস
   লিংক লগইন ছাড়াই খোলে — যাচাই করা হয়েছে।
4) API: POST /api/sms/verify {payment_id, trx_id} (X-API-Key header) — SMS
   মিললে paid, না মিললে verifying। Rate limit: প্রতি API key মিনিটে ৬০টি
   অনুরোধ, বেশি হলে 429।
5) ডকস: WooCommerce / WHMCS / SMM integration গাইড (docs.html অংশ ১২) +
   তৈরি WooCommerce প্লাগইন zip ডাউনলোড (downloads/mypay-woocommerce.zip)।
   Android অ্যাপ (Pay SMS) version/অনুমতি/ব্যাটারি নির্দেশনা অংশ ১৩-এ।
6) দোকান/ডিভাইস মুছতে confirmation আগেই ছিল — যাচাই করা হয়েছে।
7) অ্যাফিলিয়েট শর্ত/কমিশন নোট: Admin > ওয়েবসাইট লেখা থেকে বাংলা/English
   বসালে রেফারেল অংশে ইউজার দেখতে পাবে।
Redeploy দুটোই (Vercel + InfinityFree), env বদলাতে হবে না।

Kryo Pay — Inside-dashboard + Crypto update (2026-12-22 রাত)
================================================================================
1) যাচাইয়ের ধরন (Settings > যাচাই, ফি, থিম ও Telegram): TrxID /
   Sender Number Auto / Unique Amount Auto (পরিমাণে অনন্য পয়সা, যেমন ৳100.37;
   গ্রাহককে ঠিক ওই পরিমাণ পাঠাতে হবে, SMS মিললেই অটো)। ডিফল্ট + প্রতি মাধ্যম
   আলাদা ধরন; যাচাইয়ের সময় (মিনিট, default 15) চেকআউট মেয়াদ ঠিক করে।
2) SMS ডেটা: ডিভাইসের SMS খোঁজা যায়; SMS না এলে "SMS ডেটা" অংশে পেস্ট করে
   গেটওয়ে বাছলেই পরিমাণ/TrxID/প্রেরক পড়ে পেমেন্ট মিলিয়ে নেবে।
3) Telegram: BotFather বটের token + chat ID সেটিংসে বসান, বট start করে
   টেস্ট পাঠান। পেমেন্ট পেন্ডিং/সফল হলে Telegram-এ খবর যাবে।
4) প্রতি মাধ্যমে ফি % (গ্রাহক দেবে / মার্চেন্ট বহন করবে) ও চেকআউট থিম
   (Design 1-10) — ইউজার সেটিংস ও অ্যাডমিন মাধ্যম সেটিংস দুই জায়গাতেই।
5) ওয়ালেট ব্যালেন্স: Add Funds (চেকআউটে পেমেন্টে অটো যোগ, অথবা অ্যাডমিন
   অনুমোদন), ব্যালেন্স থেকে প্ল্যান কেনা/নবায়ন, Ledger হিসাব।
   অ্যাডমিন: "টপ-আপ ও ব্যালেন্স" ট্যাবে অনুমোদন/বাতিল ও ব্যালেন্স বদল।
6) স্টোর: ব্র্যান্ড নাম, ডোমেইন, WhatsApp, সাপোর্ট ইমেইল, লোগো; প্রতি
   স্টোরের আলাদা API key (sk_...) — ওই key-র পেমেন্ট শুধু ওই স্টোরের।
   Quick payment link: নতুন পেমেন্ট অংশে এক ক্লিকে লিংক বানিয়ে কপি।
7) Crypto (Binance/Bybit): ডলার রেট (default 1$ = ৳120; মার্চেন্ট নিজের,
   অ্যাডমিন ডিফল্ট বদলাতে পারে), UID + USDT TRC20/BEP20 ঠিকানা (ফরম্যাট
   যাচাই হয়), QR অটো তৈরি (চাইলে নিজের QR ছবি), read-only API key/secret
   hashed আকারে থাকে ও কখনো দেখানো হয় না। চেকআউটে MFS/Crypto ট্যাব, ঠিক
   USDT পরিমাণ (টাকা ÷ রেট), কপি বোতাম, ভুল নেটওয়ার্কের সতর্কতা।
   গ্রাহক TxHash / Binance Order ID জমা দেবে (POST /api/crypto/verify) —
   ম্যানুয়াল যাচাইয়ের সারিতে যাবে, অটো on-chain যাচাই চালু নেই।
   USDT সরাসরি মার্চেন্টের ওয়ালেটে যায়; BDT করা মার্চেন্টের নিজের কাজ,
   কোনো exchanger/custody নেই। Bybit UID ম্যানুয়াল যাচাই।
Redeploy দুটোই (Vercel + InfinityFree), env বদলাতে হবে না।

Kryo Pay — Competitor compare update (2026-12-22 রাত)
================================================================================
gateway.bd1b.com-এর সাথে তুলনা করে যোগ হয়েছে (তাদের branding/copy/দাম নেওয়া হয়নি):
1) নতুন মাধ্যম: iPay, SureCash, mCash, myCash + Binance Pay ও Bybit (crypto:
   Settings-এ UID/ঠিকানা + নেটওয়ার্ক বসান; গ্রাহক TxID জমা দেবে, আপনি/অ্যাডমিন
   যাচাই করে approve করবেন — crypto auto-match হয় না, ভুল নেটওয়ার্কে টাকা
   ফেরত নাও পেতে পারে, চেকআউটে সতর্কতা দেখায়)। পুরনো DB-তেও মাধ্যমগুলো
   একবার চালু হয়ে যাবে; Admin > Method settings থেকে বন্ধ করা যাবে।
2) প্ল্যান সীমা: দোকান/ডিভাইস/লেনদেন-প্রতি-মাস — Admin > Site settings থেকে
   বদলানো যায় (0 = আনলিমিটেড)। Default: Trial 1/1/25, Starter 1/1/100,
   Pro 5/5/আনলিমিটেড, Business সব আনলিমিটেড। Billing-এ usage meter দেখাবে।
   খেয়াল: Trial ডিভাইস এখন ১টি (আগে ২টি ছিল) — চাইলে অ্যাডমিন থেকে বাড়ান।
3) API: success_url, cancel_url, metadata, customer_name/email,
   Idempotency-Key (একই key আবার এলে একই পেমেন্ট ফেরত), GET /api/verify।
4) ডেমো চেকআউট: app.html#/demo (লগইন ছাড়া, আসল টাকা নয়) — হোমপেজ/ডকসে লিংক।
5) হোমপেজ: সরাসরি নিজের ওয়ালেটে টাকা, কাগজপত্র ছাড়া শুরু, ওয়েবসাইট ছাড়া
   পেমেন্ট লিংক, সব মাধ্যমের তালিকা, WhatsApp ভাসমান বোতাম, FAQ।
   Stats (মার্চেন্ট/প্রসেসড) Admin > Site settings-এ বসালে তবেই দেখাবে;
   ফাঁকা থাকলে লুকানো — ভুয়া সংখ্যা দেখানো হয় না।
Redeploy দুটোই (Vercel + InfinityFree), env বদলাতে হবে না।

Kryo Pay — Live-check 4 fix (2026-12-22 রাত)
================================================================================
1) Footer-এ TODO placeholder ইমেইল আর দেখাবে না; অ্যাডমিন প্যানেলে support email
   বসালে footer/contact-এ দেখাবে, WhatsApp/Telegram-ও অ্যাডমিন সেটিং থেকে আসবে।
2) রেজিস্ট্রেশনের ব্যবসার নাম Settings/প্রোফাইল ও চেকআউটে নিজে থেকে বসবে।
3) চেকআউটে Bank, CellFin ও Bangla QR মাধ্যম বাছাই করা যাবে (সেট করা থাকলে);
   Bank-এ ব্যাংক/শাখা/অ্যাকাউন্ট, Bangla QR-এ বড় QR + ডাউনলোড, নম্বর লাগবে না।
   সেট না করা থাকলে "সেট করা হয়নি" দেখাবে। Settings-এ CellFin নম্বর ও
   Bangla QR দেখানো/লুকানো অপশন যোগ হয়েছে; ব্যাংক তথ্য এখন ঠিকভাবে সেভ হয়।
4) ব্রাউজার ট্যাবের title প্রতিটি পেজ অনুযায়ী বদলাবে (Dashboard/Settings/Admin ইত্যাদি)।
Redeploy দুটোই (Vercel + InfinityFree), env বদলাতে হবে না।

Kryo Pay — All 22 Features + Docs (2026-12-22 রাত)
================================================================================
নতুন ২২টি ফিচার: ইনভয়েস, স্থায়ী পেমেন্ট পেজ (shop slug: app.html#/shop/নাম),
কুপন/ছাড়, আংশিক পেমেন্ট (ইনভয়েসের বকেয়া), রিফান্ড অনুরোধ+অ্যাডমিন অনুমোদন,
গ্রাহক তালিকা, টিম view-only, রিমাইন্ডার (WhatsApp), দৈনিক/সাপ্তাহিক রিপোর্ট,
একাধিক দোকান, অ্যাডমিন কুপন (ট্রায়াল/ছাড়), রেফারেল (দুজনেই ফ্রি দিন),
সন্দেহজনক পেমেন্ট সতর্কতা, ব্যাকআপ+পুনরুদ্ধার, একাধিক অ্যাডমিন (support সীমিত),
লাইভ কার্যকলাপ, প্ল্যান মেয়াদ শেষের তালিকা, ওয়েবসাইটের লেখা অ্যাডমিন থেকে সম্পাদনা,
TrxID নিজে বসানো, পেমেন্ট রসিদ (print/share), ডার্ক মোড চেকআউট, ব্যাংক মাধ্যম।
Docs/Setup পেজ: docs.html (মেনুতে ডকস) — বাংলা/English, API উদাহরণসহ।

Redeploy দুটোই: 1) Vercel-এ mypay-vercel-fixed-v2.zip-এর ফাইল replace করে deploy
2) InfinityFree-তে mypay-ui-infinityfree-fixed.zip-এর ফাইল replace।
Env বদলাতে হবে না। সীমা: রিফান্ড/প্ল্যান পেমেন্ট ম্যানুয়াল (অ্যাডমিন অনুমোদন),
রিমাইন্ডার WhatsApp লিংক দিয়ে (SMTP লাগে না), টিম সদস্য শুধু দেখতে পারে।

Kryo Pay — Big Update (2026-12-22 রাত): ধরন (Personal/Merchant/Agent/Bangla QR) + একটাই Bangla QR + User/Admin panel features + CORS fix
================================================================================
জরুরি CORS fix: kryopay.kesug.com থেকে "সার্ভারে পৌঁছানো যায়নি" আসছিল কারণ
Vercel-এ ALLOWED_ORIGIN-এর শেষে / (slash) ছিল, ব্রাউজার সেটা মানে না।
এখন code নিজেই slash সরিয়ে নেয় — env বদলাতে হবে না, slash থাকলেও চলবে।
তবে অবশ্যই দুটোই redeploy করতে হবে:
  1) Vercel-এ mypay-vercel-fixed-v2.zip-এর ফাইল replace করে deploy
  2) InfinityFree-তে mypay-ui-infinityfree-fixed.zip-এর ফাইল replace
     (config.js-এ আসল backend https://paygate-phi.vercel.app বসানো আছে)

ধরন (Type): Admin > Method settings-এ প্রতিটি মাধ্যমের ধরন এখন dropdown:
Personal (Send Money), Merchant (Payment), Agent (Cash In), Bangla QR।
ধরন বদলালে ধাপসমূহ (বাংলা + English) সেই ধরনের ডিফল্ট ধাপ দিয়ে নিজে
বদলে যাবে; চাইলে নিজে লিখে বদলানোও যাবে। User-এর Settings-এও একই
৪টি ধরন আছে।

একটাই Bangla QR সব MFS-এ: Admin > Method settings-এর উপরে (অথবা Site
settings-এ) একটি Bangla QR ছবি আপলোড করুন। যে মাধ্যমের ধরন "Bangla QR"
করা হবে, চেকআউটে সবগুলোতেই (bKash/Nagad/Rocket/Upay/Tap/OK Wallet)
এই একই QR বড় করে download বোতামসহ দেখাবে, নম্বর দেখাবে না/লাগবে না।
কোনো মাধ্যমের নিজের QR থাকলে সেটি আগে, মার্চেন্ট নিজের QR (Settings >
আমার Bangla QR) দিলে সেটি সবার আগে চলবে। QR আপলোড না থাকলে গ্রাহককে
পরিষ্কার বার্তা দেখাবে। *** Admin-কে অবশ্যই একবার Bangla QR আপলোড
করতে হবে এবং যেসব মাধ্যমে QR চান সেগুলোর ধরন "Bangla QR" করতে হবে। ***

User panel নতুন: পেমেন্ট খোঁজা/filter (স্ট্যাটাস/মাধ্যম/তারিখ) + CSV
export + পেমেন্ট বিস্তারিত (timeline, লিংক copy, WhatsApp share, webhook
আবার পাঠানো); ড্যাশবোর্ডে ১৪ দিনের chart + মাধ্যম অনুযায়ী মোট + ঘোষণা
ব্যানার + সতর্কতা (প্ল্যান শেষ/ডিভাইস offline); Notifications মেনু;
API ব্যবহার/শেষ ব্যবহার + Webhook URL সেভ/টেস্ট/পাঠানোর লগ; ডিভাইসের
শেষ দেখা সময়; নিজের Bangla QR + ব্যবসার লোগো + চেকআউটের রঙ;
Billing-এ লিংক/ডিভাইস ব্যবহারের meter।

Admin panel নতুন: সারসংক্ষেপ (ইউজার, আজকের/মোট পেমেন্ট, সফল টাকা,
পেন্ডিং, ট্রায়াল/পেইড ইউজার + ১৪ দিনের chart); ইউজার খোঁজা/filter,
বিস্তারিত, স্থগিত/চালু (স্থগিত হলে login ও নতুন পেমেন্ট বন্ধ), ট্রায়াল
বাড়ানো, API key reset; সব পেমেন্ট খোঁজা/filter + নোটসহ Approve/Reject;
Site settings (সাইটের নাম, support WhatsApp/Telegram/email, Bangla QR,
maintenance মোড, রেজিস্ট্রেশন চালু/বন্ধ, ট্রায়ালের দিন, প্ল্যানের দাম,
ঘোষণা ব্যানার); যোগাযোগ বার্তায় উত্তর দেওয়া হয়েছে চিহ্ন; অডিট লগ খোঁজা;
ইউজার/পেমেন্ট CSV export।

Kryo Pay — v2 Update (2026-12-22 রাত): Settings improve + SMS প্রেরকের নাম/নম্বর
================================================================================
Settings পেজ আরও professional করা হয়েছে: বড় layout, এক লাইনের scrollable
menu bar, লোগোসহ wallet row (Personal/Merchant/Agent), ১১ সংখ্যার নম্বর যাচাই,
sticky Save বোতাম।
SMS প্রেরক এখন নাম + নম্বর দুটোই বসানো যায়: মোবাইল ব্যাংকিং মাধ্যম masking
নামে SMS পাঠায় (bKash, Nagad ইত্যাদি — এক চাপে যোগ করার chip আছে), কিছু
ব্যাংক নম্বর থেকে পাঠায়। নাম অথবা নম্বর যেকোনো একটি মিললেই SMS গ্রহণ হবে;
কিছু না বসালে সব SMS গ্রহণ হবে। আগের শুধু-নম্বরের তালিকা নিজে থেকেই
নতুন তালিকায় চলে আসবে।
Redeploy আগের মতোই: zip-এর ফাইল replace করে deploy, env বদলাতে হবে না।

Kryo Pay — v2 Update (2026-12-22): Admin login fix + Menu bar + OTP বন্ধ (SMTP নেই বলে)
================================================================================
ইমেইল পাঠানোর ব্যবস্থা (SMTP/Resend) সেট করা নেই, তাই এখন OTP verification
বন্ধ: Register করলেই সরাসরি Dashboard খুলবে, API key একবার দেখা যাবে,
কোনো কোডের পেজ আসবে না। আগে যারা verification-এ আটকে ছিল, তারাও
এখন সরাসরি login করতে পারবে।
পরে ইমেইল সেট করলে OTP নিজে থেকেই আবার চালু হবে:
- Resend: RESEND_API_KEY + EMAIL_FROM, অথবা
- SMTP: SMTP_HOST + SMTP_PORT (465/587) + SMTP_USER + SMTP_PASS + SMTP_FROM
জোর করে বন্ধ রাখতে চাইলে EMAIL_VERIFICATION=off, জোর করে চালু করতে
EMAIL_VERIFICATION=on (তখন কোড Admin panel-এ দেখা যাবে)।
Forgot password: ইমেইল না থাকলে reset link Admin panel-এ দেখা যাবে
(Users & plans অংশে), মেয়াদ ১ ঘণ্টা — ইউজারকে সেই link দিলেই হবে।
যাচাই: /api/health-এ এখন emailVerification: false দেখাবে।
Redeploy আগের মতোই: zip-এর ফাইল replace করে deploy, env বদলাতে হবে না।

Kryo Pay — v2 Update (2026-12-22): Admin login fix + Menu bar
============================================================

আসল সমস্যা ছিল: /api/health চলত, কিন্তু /api/admin/login-এর মতো দুই-অংশের (nested)
API ঠিকানা Vercel-এ সার্ভারে পৌঁছাতই না (404), তাই স্ক্রিনে শুধু
"কিছু একটা ভুল হয়েছে" দেখাত। পাসওয়ার্ড বা env-এর সমস্যা ছিল না।
v2-তে routing ঠিক করা হয়েছে (api/index.js + vercel.json rewrite), তাই
সব nested API (admin login, payment method, SMS webhook ইত্যাদি) এখন চলবে।
সাথে Dashboard ও Admin-এ professional menu bar এসেছে (সব অপশন আলাদা
section-এ, মোবাইলে hamburger menu)।

আবার deploy (শুধু এটুকুই, env আবার বসাতে হবে না)
--------------------------------------------------
1. mypay-vercel-fixed-v2.zip (বা mypay-vercel-fixed.zip — একই ফাইল) unzip করুন।
2. ভেতরের সব ফাইল আপনার আগের Vercel project-এ আপলোড করুন
   (GitHub repo-তে replace করে push, অথবা Vercel CLI: vercel --prod)।
   Framework: Other। Environment Variables আগেরগুলোই থাকবে, বদলাতে হবে না।
3. Deploy শেষ হলে যাচাই করুন:
   - https://paygate-phi.vercel.app/api/health  (আগের মতোই true দেখাবে)
   - https://paygate-phi.vercel.app/app.html#/admin  খুলে admin পাসওয়ার্ড দিন।
     ভুল পাসওয়ার্ডে এখন পরিষ্কার "অ্যাডমিন পাসওয়ার্ড ভুল" দেখাবে;
     ঠিক পাসওয়ার্ডে Admin panel খুলবে, উপরে menu bar দেখা যাবে।
   - Dashboard-এ login করে menu থেকে Settings খুলুন: প্রোফাইল /
     ওয়ালেট নম্বর / পেমেন্ট লিংক ও SMS নম্বর — তিনটি আলাদা অংশ।
4. পুরনো পেজ দেখালে ব্রাউজারে hard refresh করুন (Ctrl+Shift+R)।

নিচে আগের পুরো guide রইল (env, প্রথম সেটআপ, সীমাবদ্ধতা)।

Kryo Pay — Fixed Version Deploy Guide (বাংলা)
==========================================

কী ঠিক হয়েছে (সংক্ষেপে)
- Admin login: Redis env-এর সব নাম চলবে (UPSTASH_*, KV_REST_API_*, REDIS_URL)। ভুল হলে পরিষ্কার কারণ দেখাবে, শুধু "Error" নয়।
- Checkout: মার্চেন্ট নিজের bKash/Nagad/Rocket/Upay/Tap/OK নম্বর ড্যাশবোর্ড > সেটিংস থেকে বসাবে। নম্বর না থাকলে গ্রাহক পরিষ্কার বার্তা দেখবে। QR (নম্বর+পরিমাণ+Ref), নম্বর কপি, ব্যবসার নাম, নোট, ১৫ মিনিটের timer, বাতিল বাটন, live status আছে।
- API key: masked, একবারই দেখা যায়, regenerate/revoke আছে, hashed সংরক্ষণ।
- Register: মোবাইল নম্বর, ৮+ অক্ষরের পাসওয়ার্ড, confirm, Terms checkbox। ইমেইল provider (Resend/SMTP) সেট না থাকলে OTP verification বন্ধ — সরাসরি Dashboard + API key। Provider সেট করলে OTP নিজে চালু হবে। Forgot password আছে (ইমেইল না থাকলে reset link Admin panel-এ)।
- ৩ দিনের ফ্রি ট্রায়াল, তারপর Starter ৳৪৯৯ / Pro ৳৯৯৯ / Business ৳১৪৯৯। গ্রাহক Billing থেকে প্ল্যান চাইবে, bKash-এ টাকা পেলে Admin panel থেকে Starter/Pro বাটনে ৩০ দিন চালু করবেন।
- Dashboard: Settings (ওয়ালেট/প্রোফাইল/পেমেন্ট লিংক/SMS নম্বর), Billing, পেমেন্ট লিংক তালিকা (কপি বাটন), পাসওয়ার্ড বদল, অ্যাকাউন্ট মুছা।
- SMS: ডিভাইস pairing code + webhook (POST /api/sms/webhook), পুরনো Pay SMS অ্যাপও চলবে।
- Terms/Privacy/Refund পেজ, 404 পেজ, contact form এখন backend-এ যায় (Admin panel-এ বার্তা দেখা যাবে)।

১. Vercel-এ deploy (মূল কাজ)
------------------------------
1. mypay-vercel-fixed.zip unzip করুন। ভেতরের ফোল্ডার GitHub repo-তে রাখুন অথবা Vercel CLI দিয়ে deploy করুন (Framework: Other)।
2. Vercel Project > Settings > Environment Variables-এ বসান:

   বাধ্যতামূলক:
   - UPSTASH_REDIS_REST_URL      (Upstash Redis > REST API থেকে)
   - UPSTASH_REDIS_REST_TOKEN    (একই জায়গা থেকে)
     অথবা Vercel-এর Upstash integration ব্যবহার করলে KV_REST_API_URL + KV_REST_API_TOKEN থাকলেই চলবে।
     REDIS_URL (rediss://...) থাকলেও চলবে।
   - ADMIN_PASSWORD              (আপনার নতুন শক্ত অ্যাডমিন পাসওয়ার্ড — আগেরটা চ্যাটে শেয়ার হয়েছিল, অবশ্যই বদলান)
   - SESSION_SECRET              (লম্বা random লেখা, যেমন ৪০+ অক্ষর)
   - WEBHOOK_SECRET              (লম্বা random লেখা)

   ঐচ্ছিক কিন্তু সুপারিশ করা:
   - RESEND_API_KEY + EMAIL_FROM (যেমন Kryo Pay <noreply@your-domain.com>) — ইমেইল verification/reset পাঠাতে।
     অথবা SMTP_HOST + SMTP_PORT + SMTP_USER + SMTP_PASS + SMTP_FROM।
     কোনোটাই না থাকলে OTP verification বন্ধ থাকবে (Register সরাসরি চালু হবে);
     শুধু forgot-password-এর reset link Admin panel-এ দেখা যাবে।
   - EMAIL_VERIFICATION=off/on (ঐচ্ছিক) — OTP জোর করে বন্ধ/চালু করতে।
   - ADMIN_TOTP_SECRET           (authenticator app-এর 2FA secret, base32)
   - SITE_NAME                   (ডিফল্ট Kryo Pay)
   - ALLOWED_ORIGIN + FRONTEND_URL (UI InfinityFree-তে রাখলে সেই ডোমেইন)

3. Env বসানোর পর অবশ্যই Redeploy করুন (Deployments > ... > Redeploy)।
4. যাচাই: https://your-project.vercel.app/api/health খুলুন।
   databaseConfigured, adminPasswordSet true দেখালে ঠিক আছে।
5. Admin: https://your-project.vercel.app/app.html#/admin
   (অথবা /admin দিলেও ওখানে যাবে)

২. প্রথম সেটআপ (deploy-এর পর)
------------------------------
1. নিজে Register করুন — ইমেইল সেটআপ না থাকলে সরাসরি Dashboard খুলবে, API key সেভ করুন।
2. Dashboard > সেটিংস-এ নিজের bKash/Nagad ইত্যাদি নম্বর বসান। এটা না করলে checkout-এ গ্রাহক পেমেন্ট করতে পারবে না।
3. SMS ডিভাইস যোগ করুন, key একবারই দেখা যাবে — সেভ করে Pay SMS অ্যাপে বসান।
4. public/site-config.js-এ TODO সাপোর্ট ইমেইল বদলে আসল ইমেইল বসান (WhatsApp/Telegram বসানো আছে)।
5. Admin panel থেকে পুরনো test account (Test User) মুছে ফেলুন (ইউজার তালিকায় trash বাটন)।

৩. InfinityFree UI (ঐচ্ছিক)
----------------------------
1. mypay-ui-infinityfree-fixed.zip unzip করে সব ফাইল htdocs-এ আপলোড করুন।
2. config.js-এ PG_API-তে আপনার Vercel URL বসান।
3. Vercel env-এ ALLOWED_ORIGIN ও FRONTEND_URL-এ InfinityFree ডোমেইন বসিয়ে redeploy করুন।

৪. লোকাল টেস্ট
--------------
LOCAL_TEST=1 ADMIN_PASSWORD=test SESSION_SECRET=test node dev/server.js
তারপর অন্য terminal-এ: node dev/test-local.js  (OTP বন্ধ অবস্থার পুরো টেস্ট)
OTP on/off দুই অবস্থার টেস্ট: node dev/test-otp.js  (সার্ভার লাগবে না)
সতর্কতা: LOCAL_TEST production-এ কখনো বসাবেন না (ডাটা মেমোরিতে থাকে, হারিয়ে যাবে)।

সীমাবদ্ধতা (সৎভাবে)
-------------------
- QR এখন নম্বর+পরিমাণ+Ref-এর সাধারণ QR; আসল Bangla QR (EMV) নয়। Admin > মাধ্যম সেটিংসে নিজের Bangla QR ছবি আপলোড করলে সেটাই দেখাবে।
- ইমেইল পাঠাতে Resend key + verified domain অথবা SMTP লাগবে; না থাকলে OTP verification বন্ধ থাকে, শুধু reset link Admin panel-এ দেখা যায়।
- SMS অটো-ম্যাচের জন্য Android Pay SMS অ্যাপ লাগবে (APK আগেরটাই, Play Store-এ নেই)।
- প্ল্যানের টাকা নেওয়া manual (bKash + Admin activation); অটো বিলিং নেই।
- পুরনো ইউজারদের API key প্রথম login-এ hashed হয়ে যাবে; key আগেরটাই চলবে।

নতুন আপডেট (UronToPay-gap)
---------------------------
- নতুন মাধ্যম: TallyPay, Payeer, NPSB, Bangla Multiple QR, ১২টি ব্যাংক (Islami, AB, City, Sonali, DBBL, Basic, EBL, BRAC, Bank Asia, Agrani, Jamuna, IFIC — অ্যাকাউন্ট নম্বর/শাখা/অ্যাকাউন্টের নাম সেটিংসে), ক্রিপ্টো প্রসেসর NOWPayments, OxaPay, Cryptomus, CoinPayments (merchant API key/ঠিকানা/UID; টাকা সরাসরি মার্চেন্টের অ্যাকাউন্টে, TxID/hash দিয়ে হাতে যাচাই — অটো যাচাই নেই)।
- হোমপেজের মাধ্যমের তালিকা ও সংখ্যা এখন /api/config থেকে নিজে নিজে আসে (অ্যাডমিন মাধ্যম চালু/বন্ধ করলেই বদলাবে)।
- রেফারেল: ৪ লেভেল পর্যন্ত ট্রি, লেভেলভিত্তিক সদস্য/আয়, Admin > সাইট সেটিংসে লেভেল ১-৪ কমিশন % (ডিফল্ট 10/5/3/2)। ব্যালেন্স থেকে প্ল্যান কিনলে উপরের ৪ লেভেলে কমিশন ব্যালেন্সে যোগ হবে।
- Add Funds: Admin > সাইট সেটিংসে টিউটোরিয়াল ভিডিও URL বসালে Add Funds অংশে দেখাবে; দ্রুত পরিমাণের চিপ ৳100/500/1000/5000।
- ডকসে নতুন IPN / Webhook callback সেকশন (১১ নম্বর)।
- Deploy: আগের মতোই দুই zip-ই redeploy করুন (Vercel + InfinityFree)। Env var বদলাতে হবে না। নতুন মাধ্যম পুরনো DB-তে নিজে নিজে চালু হয়ে যাবে (একবারের migration); পরে Admin > মাধ্যম সেটিংস থেকে বন্ধ করা যাবে।

নতুন আপডেট (FastPay24-gap)
----------------------------
- নতুন মাধ্যম: UPI, GRM, BanglaQR TallyKhata, Crypto (Multi-coin)। সেটিংসে নিজের UPI/GRM ID বসান; BanglaQR TallyKhata-তে Bangla QR ছবি দেখায়।
- মাল্টি-কয়েন ক্রিপ্টো: USDT/BTC/ETH/BNB/TRX/LTC/DOGE/XRP/SOL/TON/NEAR/AVAX/ADA/DOT। সেটিংস > Advanced-এ প্রতি কয়েনের ঠিকানা, নেটওয়ার্ক ও রেট (1 কয়েন = কত ৳) বসান; মার্চেন্ট রেট না থাকলে Admin > সাইট সেটিংসের কয়েন রেট JSON ব্যবহার হবে। চেকআউটে গ্রাহক কয়েন/নেটওয়ার্ক বাছে, ঠিক পরিমাণ (৳ ÷ রেট) দেখায়। TXID হাতে যাচাই হয় — অটো on-chain যাচাই নেই; ভুল নেটওয়ার্কে পাঠালে টাকা ফেরত আসে না। টাকা সরাসরি মার্চেন্টের ঠিকানায় যায়।
- সাপোর্ট যোগাযোগ বাধ্যতামূলক: সেটিংসে Support WhatsApp + Support contact দিতেই হবে (রেজিস্ট্রেশনে ফোন/ইমেইল থেকে ডিফল্ট বসে); চেকআউটে গ্রাহককে দেখায়। ড্যাশবোর্ডে অ্যাকাউন্ট শক্তি (%) ও বাকি সেটআপ দেখায়।
- ই-স্টোর লাইট: Payment page অংশে পণ্য যোগ করুন (নাম/দাম/স্টক/ছবি); স্টোরফ্রন্ট পেজে পণ্য দেখাবে, গ্রাহক অর্ডার করে সাধারণ চেকআউটে পেমেন্ট করবে, অর্ডারের অবস্থা আপডেট হবে। পণ্য/অর্ডারের তথ্য ৩০ দিন রাখা হয়।
- অ্যাফিলিয়েট উইথড্র: রেফারেল অংশ থেকে bKash/Nagad/Rocket/Upay/Binance/crypto-তে উইথড্র অনুরোধ; পরিমাণ সাথে সাথে হোল্ড হয়। Admin > উইথড্র ট্যাবে অনুমোদন/বাতিল — বাতিল হলে ব্যালেন্সে ফিরে আসে।
- USD ব্যালেন্স: ওয়ালেটে ৳-এর পাশাপাশি আনুমানিক USD দেখায় (Admin > সাইট সেটিংসে BDT/USD রেট)। Add Funds-এ USD বেছে Add Balance USD করা যায়; রেট অনুযায়ী ৳-তে বদলে চেকআউট হয়, সেটেলমেন্ট ৳-তেই থাকে।
- এনক্রিপ্টেড webhook (ঐচ্ছিক): সেটিংস > Advanced-এ নিজের webhook secret বসিয়ে AES-256-GCM এনক্রিপ্টেড payload চালু করা যায়; ডকসে PHP/Python/Node decrypt নমুনা আছে। Secret ব্যাকআপ export-এ যায় না — restore-এর পর আবার বসাতে হবে।
- টিউটোরিয়াল ভিডিও: Admin > সাইট সেটিংসে প্রতি লাইনে "শিরোনাম | URL | ক্যাটাগরি" বসালে ড্যাশবোর্ডের Tutorials অংশে দেখাবে।
- Deploy: আগের মতোই দুই zip-ই redeploy করুন (Vercel + InfinityFree)। Env var বদলাতে হবে না। নতুন মাধ্যম পুরনো DB-তে নিজে নিজে চালু হয়ে যাবে (একবারের migration); পরে Admin > মাধ্যম সেটিংস থেকে বন্ধ করা যাবে।

নতুন আপডেট (প্রফেশনাল লোগো)
------------------------------
- Kryo Pay-এর নতুন প্রফেশনাল লোগো: হোমপেজ, অ্যাপ, ডকস ও চেকআউটে নতুন লোগো মার্ক; favicon ও অ্যাপ আইকন আপডেট। ফুটারে "Made by Kryo"।
- লোগো ফাইল: public/assets/brand/ (logo-mark.svg, logo-full-light/dark.svg+png, icon 16–1024px, favicon.ico)।
- Deploy: আগের মতোই দুই zip-ই redeploy করুন (Vercel + InfinityFree)। Env var বদলাতে হবে না।

Official method logos update (2026-12-23): text-logo SVGs replaced with official brand logos in public/assets/methods/ (+coins), sources in assets/methods/SOURCES.txt. Redeploy both zips, env unchanged.

[2026-12-23] Admin login: email field removed — password only (support admin password also works, no email needed). Redeploy both zips, env vars unchanged.

[Update 2026-12-23] Ekadhik number + rotation + per-number receive limit:
- Settings > Wallet numbers: ek method-e comma diye ekadhik number (01711111111, 01822222222), max 10.
- Checkout-e number ghure ghure (kom byabohrito age) customer-ke dekhay; limit sesh number bad jay.
- Proti number-er daily/monthly hisab alada; number bodlale notun number shunno theke shuru.
- Personal limit dine 50,000 / mashe 300,000 (Bangladesh Bank MFS); Merchant 500,000/5,000,000; Agent 300,000/3,000,000; Bangla QR 500,000/5,000,000.
- Admin > Site settings theke type-wise limit, user wallet theke per-method limit bodlano jay (0 = unlimited admin-e).
- Dashboard Settings-e per-number usage bar dekhay.

[2026-12-23] Limit reminder: personal limit 80%/100% hole dashboard popup + notification + Telegram reminder; method checkout e hide/block hobe na, warning badge dekhabe (limit full — may fail, try another number/method). Rotation under-limit number age nibe.

[2026-12-23] Liquid Glass UI + notun admin/user feature:
- iOS Liquid Glass look: frosted translucent card/header/menu, strong blur, aurora gradient background, dark glass mode, iOS sliding segmented control/toggle (spring animation), smooth page transition.
- Admin notun tab: Live stats, Control center (feature flags, fraud rules, announcement/maintenance schedule, bulk action, user view-only impersonate), System health (DB/env check, auto backup schedule + ekhon-i backup).
- User notun section: Activity feed, Export center (payments/invoices/customers/wallet CSV), API playground, Saved checkout themes preview, Quick actions, Ctrl+K search command palette, Notification preferences.
- Deploy: ager motoi dui zip-i redeploy korun (Vercel + InfinityFree). Env var bodlate hobe na.

[Update 2026-12-23] Growth features (second list, NO KYC):
- User (#/growth menu): smart routing (least limit-used + most successful method first, recommended badge),
  success sound + confetti toggles, customer blacklist (phone/email blocks payment creation),
  invoice auto-reminder schedule (days before due, WhatsApp link + notification + Telegram),
  monthly sales goal tracker, staff roles view/cashier/manager (invite-time role; cashier=payments/invoices/links,
  manager=everything except settings/billing/team), checkout A/B test (design A/B, traffic split, conversion stats),
  WhatsApp catalog (from e-store products, share + public catalog page #/catalog/<uid>),
  tax/VAT report + CSV, backup schedule daily/weekly (server-made, downloadable), API IP whitelist.
- Admin (#/admin-growth menu): merchant risk score, promo campaign page (#/promo/<id>), server cost/profit tracker,
  churn alert (14+ days idle) + win-back message, method success-rate ranking, broadcast to merchants (by plan),
  IP whitelist overview, webhook retry queue (auto-retry with backoff, manual retry), landing A/B headline + view/click stats.
- No KYC document upload/approval anywhere. Redeploy both zips, env vars unchanged.

[2026-12-23] Demo checkout proper flow:
- #/demo (ba #/sandbox): nijer icchamoto amount bosano jay, Random button + quick chip (100/250/500/1000/5000) ache.
- Gateway/method logo grid theke select (MFS/Bank/QR + Crypto tab), Submit dile asol checkout-er moto pay step: nirdeshona, demo number/UID copy, Bangla QR, crypto exact USDT, 15-min expiry timer.
- "Ami payment korechi" -> sender number + Transaction ID (auto-fill demo button ache) -> Verify -> verifying animation -> success receipt (ref/method/amount/TrxID).
- DEMO banner sob step-e; kono asol taka jay na, DB-te kichu lekha hoy na. Redeploy dui zip-i, env var bodlabe na.

[Update 2026-12-23] Third feature list (voice notification BAD, KYC nai):
- User (#/tools3, "Aro tools" button): PWA install + offline app shell (manifest + sw.js),
  tip/donation checkout-e (merchant on/off, percent/custom), split payment (2-5 part, alada link, group status),
  payment link expiry (ghonta) + password, custom invoice number format (INV-{YYYY}{MM}-{SEQ:4}),
  expense tracker (category/month total), profit calculator (margin/break-even, save), customer review
  (paid payment-er pore star+comment), multi-currency display (USD/EUR/GBP/INR/AED/SAR/SGD/MYR approx).
- Admin (#/admin-tools3): merchant leaderboard (paid amount onujayi), trial-abuse detection
  (same phone/disposable email/trial spike), auto-suspend suspicious (rule on/off + run now),
  email campaign builder (audience all/active/plan; Resend/SMTP na thakle 0 sent, saved thakbe),
  FAQ editor (public /api/f3-public/faq), changelog popup (version onujayi ekbar), referral-fraud detection
  (self/same-phone/loop/burst/dead), DB storage monitor (count + approx MB), API rate limit per plan
  (trial 30/starter 60/pro 300/business 1000 per minute, SMS-verify API-te enforce), maintenance countdown
  (start/end + BN/EN message, site-e banner countdown).
- Redeploy dui zip-i (Vercel + InfinityFree), env var bodlabe na.

[Update 2026-12-23] Design: 10 checkout page designs (select one or rotate multiple, applied to real checkout) + 10 dashboard themes (instant apply, saved per user) in Design section. Redeploy both zips, env vars unchanged.

[Update 2026-12-23] Digital product selling + fifth feature list (KYC nai, voice nai):
- Digital product (#/digital): seller file upload (max ~2.5MB) ba Drive/download link diye product banay,
  flash sale price + countdown, cover image, download limit + expiry days set kora jay.
- Buyer age naam/email/mobile dey, tarpor checkout-e payment kore; payment VERIFY holei secure
  expiring download link pay (delivery page #/delivery/<id>, email provider set thakle email-eo jay,
  na thakle link + WhatsApp share). Seller dashboard-e order + delivery log, resend/revoke ache,
  notification + Telegram-e khobor jay. Digital store: #/dshop/<shop-slug>, product link #/dproduct/<id>.
- User: live visitor counter, store credit (grant + checkout-e use), first-order discount %,
  customer referral (code, discount + credit reward), QR standee print, monthly statement
  (print/PDF), bank reconciliation (CSV paste), team notes, auto dark schedule.
- Admin (#/admin-digital): verified badge (merchant email diye manual), plan comparison editor,
  blog manager (#/blog), testimonial manager, partner logos, public status page (#/status)
  + incidents, cron monitor, cache clear, retention editor + cleanup, admin 2FA force
  (on korle ADMIN_TOTP_SECRET env + 6-digit code lagbe — age secret set kore nio).
- Redeploy dui zip-i (Vercel + InfinityFree), env var bodlabe na.

[Update 2026-12-23] Fourth feature list (KYC nai, voice nai):
- User (#/insights): AI sales insight (best hour/day, method, trend, forecast, BN/EN tips),
  abandoned-checkout WhatsApp recovery (wa.me link), bundle discount (create + checkout link),
  customer segments (VIP/repeat/new/inactive), payment calendar heatmap (90 days),
  custom thank-you page (#/thanks/REF), store SEO editor (+ district for geo),
  low-stock alert (threshold + notification), order tracking (#/track/REF, delivery status update),
  gift cards (create/check/redeem/disable).
- Admin (#/admin-insights): merchant onboarding checklist progress, canned reply templates,
  revenue by method, geo map (district-wise merchants/revenue), plan upgrade nudge (send notification),
  backup restore test (temp snapshot validate, live data untouched), error log viewer (server+client),
  feature usage analytics, promo banner manager (site-wide top banner), social proof popup manager
  (anonymized recent payments + custom messages).
- Redeploy dui zip-i (Vercel + InfinityFree), env var bodlabe na.

[Update 2026-12-23] Register terms checkbox fix: checkbox + Bangla/English terms-privacy text ek row-te flex, checkbox left-e native size, text clean wrap (mobile+desktop). Sob checkbox/radio-r full-width input style bondho. Redeploy dui zip-i, env var bodlabe na.

[Copy button update] Sob copyable jinisher pashe copy icon button: API key, webhook URL, payment/invoice/referral/team link, wallet number, ref, TrxID, crypto address, UID, coupon/referral code, pairing/device key, download link, docs code. Copy hole check icon + "কপি হয়েছে" toast dekhabe. Masked API key-r pasher button chaple bujhiye dibe key lukano, notun key banale ekbar dekhabe tokhon copy korte hobe.

[Homepage premium update] Hero-te Logo 5 brand, animated checkout mockup (method cycle, progress, success), 35+ official method logo wall (bank shoho), capability stats, bento features, homepage pricing, how-it-works, FAQ. Testimonials section admin theke real testimonial dilei dekhabe — fake testimonial/stats nai. Liquid Glass, mobile perfect, BN/EN. Redeploy duitai, env var bodlabe na.

[Update 2026-12-23] Sixth feature list (KYC nai, voice nai):
- User (#/sixth, "Aro tools" menu): course sell + video unlock (payment verify hole lesson khule),
  event ticket QR (check-in + reuse block), donation page (goal bar + donor list),
  booking calendar (slot payment, full slot block), COD advance (due hisab + delivered),
  EMI/installment (down + monthly schedule, next installment pay link),
  WhatsApp order link, Facebook comment keyword payment-link reply generator,
  customer wallet/history login (#/customer, merchant credit dite pare),
  price-drop alert (dam target-e namle email/history alert), plan gift code redeem.
- Public: #/course/ID #/event/ID #/donate/ID #/book/ID #/cod/ID?key= #/emi/ID?key=
  #/waorder/ID #/fbpay/ID #/pricealert/ID #/stories #/training #/regions + live chat widget.
- Admin (#/admin-sixth): success story, demo booking confirm, affiliate contest leaderboard,
  flash coupon campaign (real admin coupon-o toiri hoy), server region status,
  training course lesson, live chat reply, method request approve, plan gift code generate,
  yearly wrapped (merchant-wise total/payments).
- Redeploy dui zip-i (Vercel + InfinityFree), env var bodlabe na.

[AI setup update 2026-12-23] Docs page-er upore + dashboard API section-e "Ek click-e AI diye setup" card:
ChatGPT / Claude / Gemini-r asol official logo shoho. "AI setup prompt copy korun" chaple ekta
complete prompt copy hobe — jekono AI-te paste korlei AI nije jiggesh korbe API key kothay paben,
website ki dhoroner, success/cancel/webhook URL ki, tarpor dorkari file khuje ba baniye
checkout + webhook signature verify + /api/verify setup kore test porjonto korbe.
Prompt-e API key thake na; key sudhu server environment variable-e bosate hobe.
Redeploy dui zip-i (Vercel + InfinityFree), env var bodlabe na.

[Mobile menu update] Mobile-e bottom nav (Home/Links/+New/Invoices/Wallet/More, admin-e Home/Checks/Payments/Users/More) + glass drawer: search, grouped sections, swipe-down/overlay/Esc close, safe-area. Desktop menu ager motoi. Redeploy both zips, env vars unchanged.

[Device key modal + SMS app v2 2026-12-23] Device/API key ekhon browser alert-e ashe na —
page-er bhitore glass modal card-e copy button shoho ashe (Esc/backdrop-e bondho).
SMS app v2.0 source ready (sms-app/ + downloads/kryo-pay-sms-app-v2-source.zip):
modern UI, pairing code diye connect (POST /api/devices/pair — one-time code, notun
device key, purono key bondho), sender filter, battery unrestricted guidance.
Ei machine-e Android SDK/JDK na thakay notun APK compile hoyni — download-e ager
pay-sms.apk ache; Android Studio diye build kore pay-sms.apk replace korun
(sms-app/README-Bangla.txt). Redeploy dui zip-i, env var bodlabe na.

[Logo update] Aparna chose logo option 5 (black minimal geometric K, teal square). New mark/full/favicon/icons applied in both builds; theme-color #0d0d12. Redeploy both zips, env vars unchanged.

[Mobile app v3 2026-12-23] Pay SMS ekhon puro Kryo Pay mobile app (v3.0, Logo 5):
login/pairing/device-key, web data sync (dashboard stats, payments, invoices/links,
notifications, device status, SMS log), payment approve/reject, notun link toiri,
copy/share, SMS forwarding pause/resume. Backend: /api/mobile/sync, payment-act,
link, sms-pause, notifications-read (user token ba X-Device-Key). Source:
sms-app/ + downloads/kryo-pay-sms-app-v3-source.zip. Redeploy dui zip-i, env var bodlabe na.

[Invoice templates update 2026-12-23] Design section-e 10-ta professional invoice
template: Classic Indigo, Emerald Ledger, Minimal White, Dark Premium, Aurora Glass,
Sunset Coral, Ocean Corporate, Rose Elegant, Gold Royal, Bank Formal. Preview card
shoho; ekta bachle sob invoice-e setai, ekadhik bachle notun invoice-e ghure ghure
asbe. Template public invoice page + Print/PDF (Print / Save PDF button)-e apply hoy.
Plan gating: Trial prothom 2-ta, Starter 5-ta, Pro/Business 10-tai khola; lock kora
template-er preview dekha jabe, use korte upgrade lagbe. Admin Site settings >
Plan limits-e proti plan-e koyta template khola thakbe (1-10) bodlano jabe.
Redeploy dui zip-i (Vercel + InfinityFree), env var bodlabe na.
APK v3.0 compile kore pay-sms.apk duita build-ei bosano hoyeche (notun signing key:
update na hole purono app uninstall kore install + abar login/pair).

Digital Product menu update: main user menu-te Payment page-er porei Digital products (BN/EN), mobile drawer-er Main group-eo ache. Digital seller page-e professional header, design category card + mobile group header glass fix, AI setup card shudhu API section-e. Redeploy dui zip-i, env var bodlabe na.
