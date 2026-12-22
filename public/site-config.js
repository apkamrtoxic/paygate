// ============================================================
//  সাইটের তথ্য — শুধু এই ফাইলটি বদলালেই হবে
//  TODO: email-এ আপনার আসল সাপোর্ট ইমেইল বসান (এখন placeholder লুকানো থাকবে না,
//  তাই প্রকাশের আগে অবশ্যই বদলান)। WhatsApp/Telegram আপনার দেওয়া তথ্য বসানো আছে।
// ============================================================
window.SITE_CONFIG = {
  brand: 'Kryo Pay',
  contact: {
    email: '', // অ্যাডমিন প্যানেল থেকে সাপোর্ট ইমেইল বসালে এখানে দেখাবে
    phone: '+880 1830-420737',
    whatsapp: '8801830420737',
    telegram: 'joy_gobinda_roy',
    address_bn: 'ঢাকা, বাংলাদেশ', // TODO: ব্যবসার ঠিকানা থাকলে বসান
    address_en: 'Dhaka, Bangladesh'
  },
  currency: '৳',
  plans: [
    { id: 'starter', popular: false, price: '499', name_bn: 'স্টার্টার', name_en: 'Starter',
      period_bn: '/ মাস', period_en: '/ month',
      desc_bn: '৩ দিনের ফ্রি ট্রায়ালের পর ছোট ব্যবসার জন্য।', desc_en: 'For small businesses after the 3-day free trial.',
      features_bn: ['সব বাংলাদেশি মোবাইল ব্যাংকিং মাধ্যম', 'Bangla QR চেকআউট', 'অটো পেমেন্ট নিশ্চিতকরণ', 'মাসে ১০০টি পেমেন্ট লিংক', '১টি SMS ডিভাইস', 'মার্চেন্ট API', 'ইমেইল সাপোর্ট'],
      features_en: ['All Bangladeshi mobile wallets', 'Bangla QR checkout', 'Automatic payment confirmation', '100 payment links/month', '1 SMS device', 'Merchant API', 'Email support'] },
    { id: 'pro', popular: true, price: '999', name_bn: 'প্রো', name_en: 'Pro',
      period_bn: '/ মাস', period_en: '/ month',
      desc_bn: 'ক্রমবর্ধমান ব্যবসার জন্য।', desc_en: 'For growing businesses.',
      features_bn: ['স্টার্টারের সবকিছু', 'আনলিমিটেড পেমেন্ট লিংক', '৫টি SMS ডিভাইস', 'Webhook', 'অগ্রাধিকার সাপোর্ট (WhatsApp / Telegram)'],
      features_en: ['Everything in Starter', 'Unlimited payment links', '5 SMS devices', 'Webhooks', 'Priority support (WhatsApp / Telegram)'] },
    { id: 'business', popular: false, price: '1499', name_bn: 'বিজনেস', name_en: 'Business',
      period_bn: '/ মাস', period_en: '/ month',
      desc_bn: 'বেশি লেনদেন ও বিশেষ চাহিদার জন্য।', desc_en: 'For high volume and special needs.',
      features_bn: ['প্রো-র সবকিছু', '১০টি SMS ডিভাইস', 'আপনার চাহিদা অনুযায়ী কাস্টমাইজেশন', 'সরাসরি সেটআপে সহায়তা', 'ডেডিকেটেড সাপোর্ট'],
      features_en: ['Everything in Pro', '10 SMS devices', 'Customisation for your needs', 'Hands-on setup help', 'Dedicated support'] }
  ]
};
