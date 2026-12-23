(function(){'use strict';
const lang=()=>localStorage.getItem('lang')||'bn';
const t=(b,e)=>lang()==='en'?e:b;
const CATS=[
 {id:'checkout',sel:'#t10-ck',icon:'<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#0d9488" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/></svg>',bn:'চেকআউট পেজ',en:'Checkout page',dbn:'গ্রাহক পেমেন্টের সময় যে পেজ দেখবে — ১০টি ডিজাইন',den:'What customers see while paying — 10 designs'},
 {id:'dash',sel:'#t10-dash',icon:'<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#0d9488" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1" fill="#0d9488"/><circle cx="15.5" cy="10" r="1" fill="#0d9488"/><path d="M12 21c4 0 2-4 6-4"/></svg>',bn:'ড্যাশবোর্ড থিম',en:'Dashboard theme',dbn:'আপনার ড্যাশবোর্ডের রং ও গ্লাস লুক — ১০টি থিম',den:'Your dashboard colours and glass look — 10 themes'},
 {id:'invoice',sel:'#inv-tpl',icon:'<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#0d9488" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z"/><path d="M9 8h6M9 12h6"/></svg>',bn:'ইনভয়েস',en:'Invoice',dbn:'ইনভয়েস পেজ, প্রিন্ট ও PDF — ১০টি টেমপ্লেট',den:'Invoice page, print and PDF — 10 templates'},
 {id:'confirm',sel:'#dz',icon:'<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#0d9488" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>',bn:'কনফার্মেশন পেজ',en:'Confirmation page',dbn:'পেমেন্ট সফল হলে গ্রাহক যা দেখবে',den:'What customers see after a successful payment'}
];
let cur=null, busy=false;
function onDesign(){return /#\/dashboard\/design/.test(location.hash||'');}
function apply(){
 if(busy||!onDesign())return;
 const cards=CATS.map(c=>document.querySelector(c.sel)).filter(Boolean);
 if(!cards.length)return;
 busy=true;
 try{
  let hub=document.getElementById('dzhub');
  if(!hub){
   hub=document.createElement('div');hub.id='dzhub';hub.className='card sec sec-design sec-design-hub';
   cards[0].parentNode.insertBefore(hub,cards[0]);
  }
  // keep hub before first card
  if(hub.nextElementSibling!==cards[0]&&cards[0].parentNode===hub.parentNode)hub.parentNode.insertBefore(hub,cards[0]);
  const html=cur?
   `<button type="button" class="dzback ghost" id="dzback">${window.svgIcon?svgIcon('back',16):''} ${t('সব ডিজাইন অপশন','All design options')}</button><div class="dzcrumb">${t('ডিজাইন','Design')} › <b>${t(CATS.find(c=>c.id===cur).bn,CATS.find(c=>c.id===cur).en)}</b></div>`
  :`<h2>${t('ডিজাইন বাছুন','Choose a design')}</h2><p class="muted">${t('আগে একটি অপশন বাছুন — তারপর শুধু ওই ডিজাইনগুলোই খুলবে।','Pick an option first — then only those designs open.')}</p><div class="dzcats">${CATS.map(c=>`<button type="button" class="dzcat ghost" data-dzcat="${c.id}"><span class="dzic">${c.icon}</span><b>${t(c.bn,c.en)}</b><small>${t(c.dbn,c.den)}</small><span class="dzgo">${t('খুলুন','Open')} →</span></button>`).join('')}</div>`;
  if(hub.dataset.v!==(cur||'hub')+lang()){hub.innerHTML=html;hub.dataset.v=(cur||'hub')+lang();
   hub.querySelectorAll('[data-dzcat]').forEach(b=>b.onclick=()=>{cur=b.dataset.dzcat;apply();window.scrollTo({top:0,behavior:'smooth'});});
   const bk=hub.querySelector('#dzback');if(bk)bk.onclick=()=>{cur=null;apply();window.scrollTo({top:0,behavior:'smooth'});};
  }
  CATS.forEach(c=>{const el=document.querySelector(c.sel);if(el)el.style.display=(cur===c.id)?'':'none';});
 }finally{busy=false;}
}
new MutationObserver(()=>apply()).observe(document.documentElement,{childList:true,subtree:true});
window.addEventListener('hashchange',()=>{if(onDesign())apply();});
apply();
})();
