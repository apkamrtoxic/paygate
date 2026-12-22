import urllib.request, urllib.parse, json
from playwright.sync_api import sync_playwright
B='http://127.0.0.1:3000/'; res=[]
def chk(n,c): res.append(c); print(('PASS ' if c else 'FAIL ')+n)
def api(path,body=None,h=None):
    r=urllib.request.Request(B+path,data=json.dumps(body).encode() if body is not None else None,headers={'Content-Type':'application/json',**(h or {})})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: return {'http':e.code,**json.loads(e.read())}
tok=api('api/register',{'name':'রাফি','email':'r@e.com','pass':'secret123'})['token']; U={'Authorization':'Bearer '+tok}
adm=api('api/admin/login',{'password':'adminpw'})['token']; A={'Authorization':'Bearer '+adm}; api('api/admin/method-save',{'key':'nagad','number':'01812345678','enabled':True},A)
dk=api('api/devices',{'name':'Phone'},U)['apiKey']; n=[0]
def paid():
    n[0]+=1; ref=api('api/payments',{'amount':100+n[0]},U)['ref']; api('api/payment/method',{'ref':ref,'method':'nagad'}); api('api/payment/submit',{'ref':ref,'sender':'01712345678','trx':f'TRX{n[0]:05d}AA'})
    r=urllib.request.Request(B+'api/device_sms',data=urllib.parse.urlencode({'message':f'You have received Tk {100+n[0]}.00 from 01712345678. TrxID TRX{n[0]:05d}AA'}).encode(),headers={'X-Device-Key':dk}); json.loads(urllib.request.urlopen(r).read()); return ref
chk('default: one design d3',api('api/me',None,U)['user']['designs']==['d3'])
r=[paid() for _ in range(3)]; chk('single design -> every payment gets d3',[api('api/payment?ref='+x)['design'] for x in r]==['d3']*3)
print(api('api/design',{'designs':[]},U)); chk('empty selection rejected',api('api/design',{'designs':[]},U).get('http')==422)
chk('invalid id rejected',api('api/design',{'designs':['d1','zzz']},U).get('http')==422)
chk('save multiple (sorted by order)',api('api/design',{'designs':['d6','d1','d4']},U)['designs']==['d1','d4','d6'])
me=api('api/me',None,U)['user']; chk('me returns list and next design',me['designs']==['d1','d4','d6'] and me['nextDesign'] in me['designs'])
nxt=me['nextDesign']; refs=[paid() for _ in range(7)]; got=[api('api/payment?ref='+x)['design'] for x in refs]; print(got)
base=['d1','d4','d6']; start=base.index(nxt); exp=[base[(start+i)%3] for i in range(7)]; chk('7 payments rotate one by one in order (d1->d4->d6->...)',got==exp)
chk('a payment keeps its design when reopened',[api('api/payment?ref='+x)['design'] for x in refs]==got)
chk('next design advances after payments',api('api/me',None,U)['user']['nextDesign']==base[(start+7)%3])
api('api/design',{'designs':['d9']},U); r2=paid(); chk('back to one design: d9',api('api/payment?ref='+r2)['design']=='d9')
chk('older payment keeps its old design',api('api/payment?ref='+refs[0])['design']==got[0])
api('api/design',{'designs':['d1','d2','d3','d4','d5','d6','d7','d8','d9','d10']},U); allr=[paid() for _ in range(10)]; g=[api('api/payment?ref='+x)['design'] for x in allr]; chk('all 10 selected: 10 payments cover all 10 designs',sorted(g)==sorted(['d%d'%i for i in range(1,11)]))
# rotation visible in real pages
with sync_playwright() as p:
    b=p.chromium.launch(); errs=[]
    for want,ref in zip(g[:3],allr[:3]):
        c=b.new_context(viewport={'width':430,'height':900}); q=c.new_page(); q.on('pageerror',lambda e:errs.append(str(e))); q.goto(B+'app.html#/c/'+ref); q.wait_for_selector('.cz'); chk(f'confirm page for payment shows its own design ({want})',q.locator(f'.cz.{want}').count()==1); c.close()
    c=b.new_context(viewport={'width':430,'height':900},device_scale_factor=2); pg=c.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.goto(B+'app.html#/login'); pg.fill('[name=email]','r@e.com'); pg.fill('[name=pass]','secret123'); pg.click('button[type=submit]'); pg.wait_for_selector('.dc')
    chk('picker shows all 10 selected with numbers',pg.locator('.dc.sel').count()==10 and pg.locator('.nxt').count()==1)
    pg.click('.dc[data-d=d10]'); pg.click('.dc[data-d=d9]'); pg.click('.dc[data-d=d8]'); pg.click('.dc[data-d=d7]'); pg.click('.dc[data-d=d5]'); pg.click('.dc[data-d=d2]'); pg.wait_for_timeout(900)
    chk('toggling off 6 leaves 4 selected',pg.locator('.dc.sel').count()==4 and api('api/me',None,U)['user']['designs']==['d1','d3','d4','d6'])
    pg.click('#dall'); pg.wait_for_timeout(500); chk('Select all',pg.locator('.dc.sel').count()==10); pg.click('#done1'); pg.wait_for_timeout(500); chk('Keep only one',pg.locator('.dc.sel').count()==1)
    pg.click('.dc[data-d=d4]'); pg.click('.dc[data-d=d6]'); pg.click('.dc[data-d=d1]'); pg.wait_for_timeout(900); pg.locator('#dz').scroll_into_view_if_needed(); pg.locator('#dz').screenshot(path='/mnt/user-data/outputs/design-picker-rotation.png')
    chk('no JS errors',not errs); print(errs); b.close()
print(f"\n{sum(res)}/{len(res)} passed")
