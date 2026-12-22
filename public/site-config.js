// ============================================================
//  সাইটের তথ্য — আপনি শুধু এই ফাইলটি বদলালেই হবে
//  (নাম, যোগাযোগ, মূল্যের প্ল্যান)
//  সতর্কতা: নিচের মূল্য ও যোগাযোগের তথ্য নমুনা। প্রকাশ করার আগে আপনার আসল তথ্য বসান।
// ============================================================
window.SITE_CONFIG = {
  brand: 'MyPay',
  contact: {
    email: 'support@example.com',
    phone: '+880 1XXX-XXXXXX',
    whatsapp: '8801XXXXXXXXX',      // শুধু সংখ্যা, দেশের কোডসহ
    telegram: 'yourusername',       // @ ছাড়া
    address_bn: 'ঢাকা, বাংলাদেশ',
    address_en: 'Dhaka, Bangladesh'
  },
  currency: '৳',
  plans: [
    { id: 'starter', popular: false, price: '0', name_bn: 'স্টার্টার', name_en: 'Starter',
      period_bn: '/ মাস', period_en: '/ month',
      desc_bn: 'নতুন শুরু করছেন? ঝামেলাহীন শুরুর জন্য।', desc_en: 'Just getting started? A simple way to begin.',
      features_bn: ['সব বাংলাদেশি মোবাইল ব্যাংকিং মাধ্যম', 'Bangla QR চেকআউট', 'অটো পেমেন্ট নিশ্চিতকরণ', '১০টি কনফার্ম পেজ ডিজাইন', 'ইমেইল সাপোর্ট'],
      features_en: ['All Bangladeshi mobile wallets', 'Bangla QR checkout', 'Automatic payment confirmation', '10 confirmation page designs', 'Email support'] },
    { id: 'pro', popular: true, price: '499', name_bn: 'প্রো', name_en: 'Pro',
      period_bn: '/ মাস', period_en: '/ month',
      desc_bn: 'ক্রমবর্ধমান ব্যবসার জন্য।', desc_en: 'For growing businesses.',
      features_bn: ['স্টার্টারের সবকিছু', 'মার্চেন্ট API ও webhook', 'একাধিক SMS ডিভাইস', 'অগ্রাধিকার সাপোর্ট (WhatsApp / Telegram)'],
      features_en: ['Everything in Starter', 'Merchant API & webhooks', 'Multiple SMS devices', 'Priority support (WhatsApp / Telegram)'] },
    { id: 'business', popular: false, price: '1499', name_bn: 'বিজনেস', name_en: 'Business',
      period_bn: '/ মাস', period_en: '/ month',
      desc_bn: 'বেশি লেনদেন ও বিশেষ চাহিদার জন্য।', desc_en: 'For high volume and special needs.',
      features_bn: ['প্রো-র সবকিছু', 'আপনার চাহিদা অনুযায়ী কাস্টমাইজেশন', 'সরাসরি সেটআপে সহায়তা', 'ডেডিকেটেড সাপোর্ট'],
      features_en: ['Everything in Pro', 'Customisation for your needs', 'Hands-on setup help', 'Dedicated support'] }
  ]
};
