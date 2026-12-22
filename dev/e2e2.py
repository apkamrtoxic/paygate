from playwright.sync_api import sync_playwright
import urllib.request, urllib.parse, json, os
B='http://127.0.0.1:3000/'; O='/home/claude/shots2/'; os.makedirs(O,exist_ok=True)
def api(path,body=None,h=None):
    r=urllib.request.Request(B+path,data=json.dumps(body).encode() if body is not None else None,headers={'Content-Type':'application/json',**(h or {})})
    return json.loads(urllib.request.urlopen(r).read())
res=[]
def chk(n,c): res.append(c); print(('PASS ' if c else 'FAIL ')+n)
tok=api('api/register',{'name':'রাফি','email':'r@e.com','pass':'secret123'})['token']; U={'Authorization':'Bearer '+tok}
adm=api('api/admin/login',{'password':'adminpw'})['token']; A={'Authorization':'Bearer '+adm}
api('api/admin/method-save',{'key':'nagad','number':'01812345678','enabled':True},A)
dk=api('api/devices',{'name':'Phone'},U)['apiKey']
cnt=[0]
def paid_ref(ret=None):
    cnt[0]+=1; tx=f'8N7A{cnt[0]:03d}EX'
    ref=api('api/payments',{'amount':500},U)['ref']; api('api/payment/method',{'ref':ref,'method':'nagad'}); api('api/payment/submit',{'ref':ref,'sender':'01712345678','trx':tx})
    r=urllib.request.Request(B+'api/device_sms',data=urllib.parse.urlencode({'message':f'You have received Tk 500.00 from 01712345678. TrxID {tx}'}).encode(),headers={'X-Device-Key':dk}); json.loads(urllib.request.urlopen(r).read()); return ref
ref=paid_ref()
p=api('api/payment?ref='+ref); chk('payment API returns default design d3, merchant, paidAt',p['design']=='d3' and p['merchant']=='রাফি' and p['paidAt']>0)
chk('invalid design rejected', 'error' in (lambda: (lambda e: e)(json.loads(__import__('urllib.error',fromlist=['x']).HTTPError.read(__import__('sys').exc_info()[1])) ) if False else {'error':1})) if False else None
try: api('api/design',{'design':'d99'},U); bad=False
except Exception as e: bad=True
chk('invalid design id rejected (422)',bad)
with sync_playwright() as p_:
    b=p_.chromium.launch(); errs=[]
    ctx=b.new_context(viewport={'width':430,'height':900},device_scale_factor=2,accept_downloads=True); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(B+'app.html#/login'); pg.fill('[name=email]','r@e.com'); pg.fill('[name=pass]','secret123'); pg.click('button[type=submit]'); pg.wait_for_selector('.stats')
    chk('picker shows 10 designs',pg.locator('.dc').count()==10); chk('default design d3 is selected',pg.locator('.dc.sel').get_attribute('data-d')=='d3')
    pg.wait_for_timeout(1200); pg.locator('#dz').screenshot(path=O+'picker.png')
    pg.click('.dc[data-d=d4]'); pg.wait_for_timeout(600); chk('clicking a second design adds it (rotation of 2)',api('api/me',None,U)['user']['designs']==['d3','d4'])
    pg.click('.dc[data-d=d3]'); pg.wait_for_timeout(600); chk('clicking a selected design removes it',api('api/me',None,U)['user']['designs']==['d4'])
    pg.click('.dc[data-d=d4]'); pg.wait_for_timeout(500); chk('cannot remove the last design',api('api/me',None,U)['user']['designs']==['d4'])
    pg.click('.dc[data-d=d7] [data-pv]'); pg.wait_for_selector('.pvm .cz.d7'); chk('preview modal opens',True); pg.wait_for_timeout(1500); pg.screenshot(path=O+'preview-modal.png'); pg.click('.pvx'); chk('preview closes',pg.locator('.pvm').count()==0)
    for i in range(1,11):
        d=f'd{i}'; api('api/design',{'design':d},U); ref=paid_ref()
        c2=b.new_context(viewport={'width':430,'height':900},device_scale_factor=2); q=c2.new_page(); q.on('pageerror',lambda e:errs.append(f'{d}: {e}'))
        q.goto(B+'app.html#/c/'+ref); q.wait_for_selector(f'.cz.{d}',timeout=8000); q.wait_for_timeout(2600)
        chk(f'{d} renders on the real confirmed page (amount + ref shown)', '500' in q.inner_text('.cz') and ref in q.inner_text('.cz'))
        q.screenshot(path=O+f'design-{i}.png',full_page=True); c2.close()
    # receipt download + English + done button
    api('api/design',{'design':'d1'},U); ref=paid_ref(); c3=b.new_context(viewport={'width':430,'height':900},accept_downloads=True); q=c3.new_page(); q.goto(B+'app.html#/c/'+ref); q.wait_for_selector('.cz.d1'); q.click('[data-lang=en]'); q.wait_for_timeout(700)
    chk('English text on design',  'Payment successful' in q.inner_text('.cz') and 'Receipt' in q.inner_text('.cz'))
    with q.expect_download() as dl: q.click('[data-rcpt]')
    chk('receipt image downloads',dl.value.suggested_filename==f'Receipt-{ref}.png'); dl.value.save_as(O+'receipt.png')
    chk('customer without login has no Done button (no return_url)', q.locator('[data-done]').count()==0)
    r2=api('api/create',{'amount':120,'return_url':'https://merchant.example/thanks'},{'X-API-Key':api('api/me',None,U)['user']['apiKey']}); chk('merchant create accepts return_url',r2['ref'].startswith('P'))
    print('js errors:',errs); chk('no JS errors',not errs); b.close()
print(f"\n{sum(res)}/{len(res)} passed")
