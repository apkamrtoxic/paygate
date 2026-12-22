from playwright.sync_api import sync_playwright
import os
B='http://127.0.0.1:3000/'; O='/home/claude/shots3/'; os.makedirs(O,exist_ok=True); res=[]
def chk(n,c): res.append(c); print(('PASS ' if c else 'FAIL ')+n)
pages=['index','services','solutions','pricing','about','faq','contact']
with sync_playwright() as p:
    b=p.chromium.launch(); errs=[]; bad=[]
    d=b.new_context(viewport={'width':1280,'height':800},device_scale_factor=1); pg=d.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('response',lambda r: bad.append(r.url) if r.status>=400 else None)
    for n in pages:
        pg.goto(B+('' if n=='index' else n+'.html')); pg.wait_for_load_state('networkidle'); pg.evaluate("document.querySelectorAll('.rv').forEach(e=>e.classList.add('in'))"); pg.wait_for_timeout(1500)
        chk(f'{n}: loads, has nav + footer',pg.locator('header.nav').count()==1 and pg.locator('footer').count()==1)
        pg.screenshot(path=O+f'{n}-desktop.png',full_page=True)
    pg.goto(B); chk('home visible title is Bengali by default',pg.locator('html').get_attribute('lang')=='bn' and pg.locator('h1').first.is_visible())
    pg.click('[data-setlang=en]'); pg.wait_for_timeout(300); chk('English toggle swaps text + title',pg.locator('h1').first.inner_text().startswith('Accept payments') and 'Payment gateway' in pg.title() or 'simple payment gateway' in pg.title().lower())
    pg.goto(B+'pricing.html'); pg.wait_for_selector('.plan'); chk('pricing renders 3 plans from site-config.js',pg.locator('.plan').count()==3 and pg.locator('.plan.pop').count()==1 and 'Starter' in pg.inner_text('#plans'))
    chk('language choice persists across pages (English on pricing)',pg.locator('html').get_attribute('lang')=='en')
    pg.goto(B+'contact.html'); chk('contact info filled from config',pg.locator('[data-c=email]').first.get_attribute('href').startswith('mailto:'))
    pg.goto(B); pg.click('.hero a:has-text("Register")'); pg.wait_for_url('**app.html#/register'); pg.wait_for_selector('input[name=name]'); chk('Register button opens the register page of the app',True)
    pg.goto(B+'app.html#/register'); pg.click('a:has-text("Back to website")'); pg.wait_for_url(B+'index.html'); chk('app has a link back to the website',True)
    pg.goto(B); pg.click('.nav a:has-text("Log in")'); pg.wait_for_url('**app.html#/login'); chk('Log in button opens the login page',True)
    pg.goto(B+'solutions.html'); pg.click('.nav nav a:has-text("Pricing")'); pg.wait_for_url('**pricing.html'); chk('navigation links work',True)
    m=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2); q=m.new_page(); q.on('pageerror',lambda e:errs.append('m:'+str(e)))
    q.goto(B); q.wait_for_load_state('networkidle'); q.evaluate("document.querySelectorAll('.rv').forEach(e=>e.classList.add('in'))"); q.wait_for_timeout(1200); q.screenshot(path=O+'index-mobile.png',full_page=True)
    q.click('.burger'); q.wait_for_timeout(300); chk('mobile menu opens',q.locator('.nav nav.open').count()==1); q.screenshot(path=O+'mobile-menu.png')
    ov=q.evaluate("document.documentElement.scrollWidth>document.documentElement.clientWidth+2"); chk('no sideways scroll on mobile',not ov)
    for n in ['pricing','services']: q.goto(B+n+'.html'); q.wait_for_timeout(500); q.evaluate("document.querySelectorAll('.rv').forEach(e=>e.classList.add('in'))"); chk(f'{n}: no sideways scroll on mobile',not q.evaluate("document.documentElement.scrollWidth>document.documentElement.clientWidth+2")); q.screenshot(path=O+f'{n}-mobile.png',full_page=True)
    chk('no broken files (404/500)',not bad); print(bad[:5]); chk('no JS errors',not errs); print(errs); b.close()
print(f"\n{sum(res)}/{len(res)} passed")
