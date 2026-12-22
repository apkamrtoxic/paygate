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
