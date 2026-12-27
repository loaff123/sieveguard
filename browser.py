"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import subprocess
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def check_layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not page.evaluate("""[...document.querySelectorAll('button,select,input,textarea')].some(
        e=>e.offsetWidth>0 && !(e.textContent.trim() || e.labels?.length || e.getAttribute('aria-label')))""")
        assert not page.evaluate("""[...document.querySelectorAll('input,select,button')].some(
        e=>e.offsetWidth && !e.closest(".scroll") && e.getBoundingClientRect().right > innerWidth+0.5)""")

    def ready():
        expect(L('#studio')).to_be_visible(timeout=15000)
        expect(L('#export')).to_be_enabled()
        check_layout()

    def download(id):
        with page.expect_download() as d:
            click(id)
        return d.value.path().read_bytes()

    example=json.loads(get('evidence/basin.json'))['solution']
    page.goto(url,wait_until='networkidle')
    ready()
    expect(L('#badge')).to_have_text('Meets target')
    assert '24.7050' in L('#recipe').inner_text()
    assert '-1.52' in L('#compare').inner_text()
    assert len(L('#table tbody tr').all())==10
    page.screenshot(path=out/f'en-{w}.png',full_page=True)
    report=json.loads(download('export'))
    assert report['solution']==example and report['trial'] is None and report['k']==1
    assert report['input']==get('examples/basin.csv').decode()
    assert download('sheet').decode().splitlines()[1].endswith(',3.27,0.27')
    L('#level2').focus()
    page.keyboard.press('Enter')
    expect(L('#badge')).to_have_text('No feasible mix')
    expect(L('#level2')).to_be_focused()
    assert '0.41' in L('#compare').inner_text()
    click('level1')
    click('manual')
    L('#count0').fill('0')
    expect(L('#try')).to_be_disabled()
    click('cheap')
    click('try')
    expect(L('#badge')).to_have_text('Trial misses target')
    trial=download('export')
    assert json.loads(trial)['trial']['margin']==-15200
    assert '1.77' in L('#level1').inner_text()
    with tempfile.TemporaryDirectory() as folder:
        artifact=Path(folder)/'report.json'
        artifact.write_bytes(trial)
        subprocess.check_output(['node',str(ROOT/'cli.mjs'),'verify',str(ROOT/'examples/basin.csv'),str(artifact)])
        artifact.write_bytes(trial.replace(b'-15200',b'-15199',1))
        fail=subprocess.run(['node',str(ROOT/'cli.mjs'),'verify',str(ROOT/'examples/basin.csv'),str(artifact)],capture_output=True)
        assert fail.returncode==1 and b'report mismatch' in fail.stderr
    click('level0')
    expect(L('#badge')).to_have_text('Meets target')
    click('back')
    click('info')
    expect(L('#help')).to_be_visible()
    page.keyboard.press('Escape')
    expect(L('#info')).to_be_focused()
    click('level1')
    click('lang')
    expect(L('#badge')).to_have_text('达到目标')
    check_layout()
    page.screenshot(path=out/f'zh-{w}.png',full_page=True)
    click('edit')
    check_layout()
    assert download('csv').decode()==report['input']
    assert page.evaluate("document.getElementById('editor').scrollWidth<=document.getElementById('editor').clientWidth")
    last = L('#grid input').last
    last.focus()
    expect(last).to_be_in_viewport()
    last.press('Shift+Tab')
    expect(L('#grid input').nth(-2)).to_be_in_viewport()
    guard=page.get_by_label('目标余量',exact=True)
    guard.fill('12')
    expect(L('#apply')).to_be_disabled()
    guard.fill('0.5')
    expect(L('#apply')).to_be_enabled()
    page.get_by_label('名称 1',exact=True).fill('岩料 甲')
    changed=download('csv')
    assert changed.startswith(b'batch,100,0.5') and '岩料 甲' in changed.decode()
    click('toggle')
    L('#text').fill(report['input'].replace('Basalt','<img>'))
    expect(L('#apply')).to_be_disabled()
    click('reset')
    L('#file').set_input_files(dict(name='large.csv',mimeType='text/csv',buffer=b'a'*32769))
    expect(L('#apply')).to_be_disabled()
    click('reset')
    L('#file').set_input_files(dict(name='valid.csv',mimeType='text/csv',buffer=changed))
    expect(guard).to_have_value('0.5')
    click('apply')
    ready()
    assert '岩料 甲' in L('#recipe').inner_text()
    with tempfile.TemporaryDirectory() as folder:
        csv=Path(folder)/'test.csv'
        csv.write_bytes(changed)
        expected=json.loads(subprocess.check_output(['node',str(ROOT/'cli.mjs'),'solve',str(csv)]))['solution']
    assert json.loads(download('export'))['solution']==expected
    click('edit')
    click('toggle')
    # A narrow exact requirement with a positive guard is infeasible even at k=0.
    L('#text').fill('batch,1,0.01\nmm,0.1,1\nmin,20,100\nmax,70,100\n'+
                   ''.join(f'pile,P{i},10000,0,1\nlow,30,100\nnom,40,100\nhigh,50,100\n' for i in range(6)))
    click('apply')
    ready()
    expect(L('#badge')).to_have_text('无可行配方')
    click('level6')
    assert '0.01' in L('#compare').inner_text()
    check_layout()
    click('lang')
    page.reload(wait_until='networkidle')
    ready()
    assert json.loads(download('export'))['solution']==example
    assert all(u.startswith(url) for u in seen),seen
    assert {url+x for x in ('app.mjs','grid.mjs','style.css','examples/basin.csv')}<=seen
    assert not errors,errors
    print('PASS',w,h,'EN ZH, keyboard, layout, trial, infeasibility, grid, CSV, errors, downloads, CLI, reload',flush=True)
    page.close()


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/sieveguard/'
        else:
            stage=Path(temp)/'sieveguard'
            stage.mkdir()
            for f in WEB:
                (stage/f).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/sieveguard/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()
