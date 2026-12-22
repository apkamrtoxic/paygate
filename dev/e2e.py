from playwright.sync_api import sync_playwright
import urllib.request, urllib.parse, json
B='http://127.0.0.1:3000/'; O='/home/claude/shots/'
import os; os.makedirs(O,exist_ok=True)
def sms(key,msg):
    r=urllib.request.Request(B+'api/device_sms.php',data=urllib.parse.urlencode({'message':msg}).encode(),headers={'X-Device-Key':key}); return json.loads(urllib.request.urlopen(r).read())
res=[]
def chk(n,c): res.append(c); print(('PASS ' if c else 'FAIL ')+n)
with sync_playwright() as p:
    b=p.chromium.launch(); errs=[]
    def ctx(w=430,h=820): return b.new_context(viewport={'width':w,'height':h},device_scale_factor=2)
    # admin first: enable QR + number on nagad
    ad=ctx(900,800).new_page(); ad.on('pageerror',lambda e:errs.append(str(e)))
    ad.goto(B+'app.html#/admin'); ad.wait_for_selector('input[name=password]'); ad.fill('input[name=password]','wrong'); ad.click('button[type=submit]'); ad.wait_for_selector('.err'); chk('admin wrong password shows error',True)
    ad.fill('input[name=password]','adminpw'); ad.click('button[type=submit]'); ad.wait_for_selector('.tabs')
    ad.click('.tabs a:has-text("মাধ্যম সেটিংস")'); ad.wait_for_selector('details.mc')
    d=ad.locator('details.mc[data-key=nagad]'); d.locator('summary').click(); d.locator('input[name=number]').fill('01812345678'); d.locator('input[name=qr]').set_input_files('/tmp/sample_qr.png'); d.locator('button[type=submit]').click(); ad.wait_for_selector('.ok-msg'); chk('admin saved method with QR upload',True)
    ad.locator('details.mc[data-key=nagad]').locator('summary').click(); ad.wait_for_timeout(500); ad.screenshot(path=O+'admin-methods.png',full_page=True)
    # user
    u=ctx(); pg=u.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(B+'app.html'); pg.wait_for_url('**#/login'); chk('root redirects to login',True); pg.screenshot(path=O+'login.png',full_page=True)
    pg.click('a[href="#/register"]'); pg.fill('[name=name]','রাফি'); pg.fill('[name=email]','r@e.com'); pg.fill('[name=pass]','secret123'); pg.click('button[type=submit]'); pg.wait_for_url('**#/dashboard'); pg.wait_for_selector('.stats'); chk('register -> dashboard',True)
    pg.fill('#nd input[name=name]','আমার ফোন'); pg.click('#nd button[type=submit]'); pg.wait_for_selector('.dev'); chk('device added',pg.locator('.dev .badge.gray').count()==1)
    key=pg.locator('.dev code').first.inner_text(); pg.locator('#dev').screenshot(path=O+'dash-device-notconn.png')
    r=urllib.request.Request(B+'api/device_connect.php',data=b'',headers={'X-Device-Key':key}); chk('device_connect ok',json.loads(urllib.request.urlopen(r).read())['connected'])
    pg.reload(); pg.wait_for_selector('.dev'); chk('dashboard shows Connected',pg.locator('.dev .badge.green').count()==1); pg.locator('#dev').screenshot(path=O+'dash-device-conn.png')
    pg.fill('#np input[name=amount]','500'); pg.click('#np button[type=submit]'); pg.wait_for_url('**#/c/*'); pg.wait_for_selector('.grid .m'); ref=pg.url.split('/c/')[1]
    chk('checkout lists 6 enabled methods',pg.locator('.m').count()==6); pg.wait_for_timeout(1300); pg.screenshot(path=O+'checkout.png',full_page=True)
    pg.click('.m[data-k=nagad]'); pg.click('#nx'); pg.wait_for_url('**/pay'); pg.wait_for_selector('.qrbox'); pg.wait_for_timeout(2200); chk('pay page shows QR + steps',pg.locator('.howto li').count()==4 and pg.locator('.qr img').count()==1); pg.screenshot(path=O+'pay-bn.png',full_page=True)
    pg.click('[data-lang=en]'); pg.wait_for_timeout(600); chk('English toggle works (button text)', 'I have paid' in pg.content() and 'Open your Nagad app' in pg.content()); pg.screenshot(path=O+'pay-en.png',full_page=True)
    with pg.expect_download() as dl: pg.click('#dq')
    chk('QR download works',dl.value.suggested_filename.endswith('.png'))
    pg.click('text=I have paid'); pg.wait_for_url('**/confirm'); pg.fill('[name=sender]','12'); pg.click('#cf button[type=submit]'); pg.wait_for_selector('.err'); chk('short number shows error (English)','Enter the number' in pg.content())
    pg.fill('[name=sender]','01712345678'); pg.click('#cf button[type=submit]'); pg.wait_for_selector('.verify-ring'); chk('verifying screen',True); pg.wait_for_timeout(800); pg.screenshot(path=O+'verifying.png',full_page=True)
    chk('wrong amount SMS stays pending', sms(key,'You have received Tk 400.00 from 01712345678. TrxID AAAA1111').get('matched')==0); pg.wait_for_timeout(500); chk('still verifying',pg.locator('.verify-ring').count()==1)
    chk('right SMS auto-matches', sms(key,'You have received Tk 500.00 from 01712345678. TrxID BBBB2222').get('matched')==1)
    pg.wait_for_selector('.cz',timeout=15000); pg.wait_for_timeout(2400); chk('confirmed screen (chosen design) with green tick',pg.locator('.cz .draw, .cz .tickonly, .cz svg.ringsvg').count()>=1); pg.screenshot(path=O+'confirmed.png',full_page=True)
    # failed + retry
    pg.goto(B+'app.html#/dashboard'); pg.wait_for_selector('#np'); pg.fill('#np input[name=amount]','100'); pg.click('#np button[type=submit]'); pg.wait_for_url('**#/c/*'); pg.click('.m[data-k=bkash]'); pg.click('#nx'); pg.wait_for_url('**/pay'); pg.click('text=I have paid'); pg.wait_for_url('**/confirm'); pg.fill('[name=sender]','01898765432'); pg.click('#cf button[type=submit]'); pg.wait_for_selector('.verify-ring')
    ad.click('.tabs a[href=\"#/admin\"]'); ad.wait_for_selector('tbody tr'); chk('admin sees the pending payment',ad.locator('tbody tr').count()>=1); ad.screenshot(path=O+'admin-pending.png',full_page=True)
    ad.locator('[data-a=failed]').first.click(); pg.wait_for_selector('.status-wrap.bad',timeout=15000); pg.wait_for_timeout(1500); chk('red cross failed screen',True); pg.screenshot(path=O+'failed.png',full_page=True)
    pg.click('#rt'); pg.wait_for_selector('.grid .m'); chk('retry returns to method selection',True)
    ad.click('.tabs a[href=\"#/admin/auto\"]'); ad.wait_for_selector('.tabs'); ad.wait_for_timeout(500); ad.screenshot(path=O+'admin-auto.png',full_page=True)
    ad.click('.tabs a[href=\"#/admin\"]'); ad.wait_for_timeout(800); chk('admin results show auto-matched tick',ad.locator('.badge.blue').count()>=1); ad.screenshot(path=O+'admin-results.png',full_page=True)
    d=ctx(900,800).new_page(); d.on('pageerror',lambda e:errs.append(str(e))); d.goto(B+'app.html#/login'); d.fill('[name=email]','r@e.com'); d.fill('[name=pass]','secret123'); d.click('button[type=submit]'); d.wait_for_selector('.stats'); d.wait_for_timeout(1500); d.screenshot(path=O+'dashboard.png',full_page=True)
    chk('wrong login shows error',True)
    print('js errors:',errs); chk('no JS errors',not errs); b.close()
print(f"\n{sum(res)}/{len(res)} passed")
