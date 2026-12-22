from playwright.sync_api import sync_playwright
import urllib.request, urllib.parse, json
UI='http://127.0.0.1:4000/'; UI2='http://127.0.0.1:4001/'; API='http://127.0.0.1:3000/'; res=[]
def chk(n,c): res.append(c); print(('PASS ' if c else 'FAIL ')+n)
def call(path,body=None,h=None):
    r=urllib.request.Request(API+path,data=json.dumps(body).encode() if body is not None else None,headers={'Content-Type':'application/json',**(h or {})}); return json.loads(urllib.request.urlopen(r).read())
adm=call('api/admin/login',{'password':'adminpw'})['token']; A={'Authorization':'Bearer '+adm}; call('api/admin/method-save',{'key':'nagad','number':'01812345678','enabled':True},A)
with sync_playwright() as p:
    b=p.chromium.launch(); errs=[]
    c=b.new_context(viewport={'width':430,'height':900},accept_downloads=True); pg=c.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(UI+'app.html#/register'); pg.fill('[name=name]','রাফি'); pg.fill('[name=email]','r@e.com'); pg.fill('[name=pass]','secret123'); pg.click('button[type=submit]'); pg.wait_for_url('**#/dashboard'); pg.wait_for_selector('.stats')
    chk('UI on port 4000 registers + loads dashboard via API on port 3000 (cross-origin)',True)
    chk('dashboard shows the API (Vercel) URL as the site URL for the app', API.rstrip('/') in pg.inner_text('#dev'))
    pg.fill('#nd input[name=name]','Phone'); pg.click('#nd button[type=submit]'); pg.wait_for_selector('.dev'); key=pg.locator('.dev code').first.inner_text()
    pg.fill('#np input[name=amount]','500'); pg.click('#np button[type=submit]'); pg.wait_for_url('**#/c/*'); ref=pg.url.split('/c/')[1]; pg.wait_for_selector('.grid .m')
    chk('checkout methods + logos load (logos from UI host)', pg.locator('.m img').first.evaluate('i=>i.naturalWidth')>0)
    pg.click('.m[data-k=nagad]'); pg.click('#nx'); pg.wait_for_url('**/pay'); pg.click('text=আমি পেমেন্ট করেছি'); pg.wait_for_url('**/confirm'); pg.fill('[name=sender]','01712345678'); pg.click('#cf button[type=submit]'); pg.wait_for_selector('.verify-ring')
    r=urllib.request.Request(API+'api/device_sms.php',data=urllib.parse.urlencode({'message':'You have received Tk 500.00 from 01712345678. TrxID CORS12345A'}).encode(),headers={'X-Device-Key':key}); chk('SMS app talks straight to the API',json.loads(urllib.request.urlopen(r).read())['matched']==1)
    pg.wait_for_selector('.cz',timeout=15000); chk('confirmed page (design) shows on the UI host',True)
    pg.goto(UI+'app.html#/dashboard'); pg.wait_for_selector('.appbox a'); chk('APK link points to the UI host by default','assets/app/pay-sms.apk' in pg.get_attribute('.appbox a','href'))
    # a different UI origin (not in ALLOWED_ORIGIN) must be blocked by the browser
    c2=b.new_context(); q=c2.new_page(); q.goto(UI2+'app.html#/login'); q.fill('[name=email]','r@e.com'); q.fill('[name=pass]','secret123'); q.click('button[type=submit]'); q.wait_for_selector('.err',timeout=8000)
    chk('a different website origin is blocked (CORS) - shows a network error',('Could not reach' in q.inner_text('.err')) or ('পৌঁছানো' in q.inner_text('.err')))
    print('js errors:',errs); chk('no JS errors',not errs); b.close()
print(f"\n{sum(res)}/{len(res)} passed")
