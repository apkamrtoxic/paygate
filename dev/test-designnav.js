'use strict';const fs=require('fs'),path=require('path');let pass=0,fail=0;const ok=(n,c)=>{c?(pass++,console.log('PASS',n)):(fail++,console.log('FAIL',n));};
for(const[label,dir]of[['vercel','../public'],['ui','../../ui-infinityfree']]){
 const js=fs.readFileSync(path.join(__dirname,dir,'designnav.js'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,dir,'designnav.css'),'utf8');
 const html=fs.readFileSync(path.join(__dirname,dir,'app.html'),'utf8');
 ok(label+' 4 categories',["checkout","dash","invoice","confirm"].every(x=>js.includes("id:'"+x+"'")));
 ok(label+' selectors',["#t10-ck","#t10-dash","#inv-tpl","#dz"].every(x=>js.includes(x)));
 ok(label+' hub+back+bn/en',js.includes('dzhub')&&js.includes('dzback')&&js.includes('সব ডিজাইন অপশন')&&js.includes('All design options'));
 ok(label+' only selected shown',js.includes("cur===c.id")&&js.includes("display"));
 ok(label+' no emoji icons',!/[\u{1F300}-\u{1FAFF}]/u.test(js)&&js.includes('<svg'));
 ok(label+' css+html linked',css.includes('.dzcats')&&html.includes('designnav.css')&&html.includes('designnav.js'));
}
console.log(pass+'/'+(pass+fail)+' PASS');process.exit(fail?1:0);
