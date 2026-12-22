MyPay — Final bd1b-gap update (2026-12-22 রাত)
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

MyPay — Inside-dashboard + Crypto update (2026-12-22 রাত)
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

MyPay — Competitor compare update (2026-12-22 রাত)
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

MyPay — Live-check 4 fix (2026-12-22 রাত)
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

MyPay — All 22 Features + Docs (2026-12-22 রাত)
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

MyPay — Big Update (2026-12-22 রাত): ধরন (Personal/Merchant/Agent/Bangla QR) + একটাই Bangla QR + User/Admin panel features + CORS fix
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

MyPay — v2 Update (2026-12-22 রাত): Settings improve + SMS প্রেরকের নাম/নম্বর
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

MyPay — v2 Update (2026-12-22): Admin login fix + Menu bar + OTP বন্ধ (SMTP নেই বলে)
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

MyPay — v2 Update (2026-12-22): Admin login fix + Menu bar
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

MyPay — Fixed Version Deploy Guide (বাংলা)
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
   - RESEND_API_KEY + EMAIL_FROM (যেমন MyPay <noreply@your-domain.com>) — ইমেইল verification/reset পাঠাতে।
     অথবা SMTP_HOST + SMTP_PORT + SMTP_USER + SMTP_PASS + SMTP_FROM।
     কোনোটাই না থাকলে OTP verification বন্ধ থাকবে (Register সরাসরি চালু হবে);
     শুধু forgot-password-এর reset link Admin panel-এ দেখা যাবে।
   - EMAIL_VERIFICATION=off/on (ঐচ্ছিক) — OTP জোর করে বন্ধ/চালু করতে।
   - ADMIN_TOTP_SECRET           (authenticator app-এর 2FA secret, base32)
   - SITE_NAME                   (ডিফল্ট MyPay)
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
