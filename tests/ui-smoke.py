"""Local, network-isolated Chromium UI regression checks (no music or user data).
Usage: python tests/ui-smoke.py [site-root]  # default: repository root or ../dist
Requires Python playwright and a local Chromium. Set CHROMIUM_PATH if needed.
"""
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
import json, os, re, shutil, sys
from playwright.sync_api import sync_playwright

repo = Path(__file__).resolve().parent.parent
root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else (repo / "dist" if (repo / "dist/index.html").exists() else repo)
assert (root / "index.html").exists(), root
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

def rgb(c):
    m = re.fullmatch(r"rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*[\d.]+)?\)", c)
    assert m, c
    return list(map(float, m.groups()))

def luminance(vals):
    vals=[x/255 for x in vals]
    return sum((x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4)*w for x,w in zip(vals,(.2126,.7152,.0722)))
def contrast(a,b):
    u,v=sorted([luminance(rgb(a)),luminance(rgb(b))])
    return (v+.05)/(u+.05)

def assert_layout(page):
    geometry=page.evaluate("""() => {
      const rect = e => e.getBoundingClientRect();
      return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,
        controlOverflow:Array.from(document.querySelectorAll('#level button,.view-actions button,.deck button,.deck select,.deck input, #side .tabs button')).filter(e=>e.offsetWidth>0 && (rect(e).left<-.5 || rect(e).right>innerWidth+.5)).map(e=>e.id||e.textContent)} }""")
    assert geometry["scroll"] <= geometry["width"] + 1 and not geometry["controlOverflow"], geometry

def colors_of_blocks(page):
    return page.locator(".rm-block").evaluate_all("""xs => xs.filter(e=>e.textContent.trim()).map(e=>({
      band:e.dataset.band, playing:e.classList.contains('rm-playing'),
      text:getComputedStyle(e).color, bg:getComputedStyle(e,'::before').backgroundColor}))""")

def check_blocks(page):
    pairs = colors_of_blocks(page)
    assert pairs and any(x["playing"] for x in pairs), pairs
    ratios = [round(contrast(x["text"], x["bg"]),2) for x in pairs]
    assert min(ratios) >= 4.5, (pairs,ratios)
    return min(ratios)

server=ThreadingHTTPServer(("127.0.0.1",0),partial(QuietHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{server.server_port}/"
results=[]
try:
    with sync_playwright() as pw:
        opts={"headless":True,"args":["--no-sandbox","--disable-dev-shm-usage"]}
        executable=os.getenv("CHROMIUM_PATH")
        if not executable and not Path(pw.chromium.executable_path).is_file():
            executable=shutil.which("chromium") or shutil.which("chromium-browser")
        if executable: opts["executable_path"]=executable
        browser=pw.chromium.launch(**opts)
        for w,h in [(320,568),(390,844),(1280,800)]:
            ctx=browser.new_context(viewport={"width":w,"height":h}, color_scheme="light")
            ctx.route("**/*",lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
            page=ctx.new_page()
            errors=[]
            page.on("pageerror", lambda exc:errors.append(str(exc)))
            page.goto(url,wait_until="domcontentloaded")
            page.locator("#bpm").wait_for()
            assert page.locator("body").evaluate("(el)=>el.classList.contains('basic')")
            assert not page.locator("#side").is_visible()
            assert_layout(page)
            page.locator("#level button[data-l=adv]").click()
            assert page.locator("#side").is_visible()
            page.locator("#meter").select_option("custom")
            page.locator("#customNum").select_option("16")
            page.locator("#customDen").select_option("32")
            page.locator("#customApply").click()
            assert page.locator("#cells button").count()==16
            dims=page.locator("#cells button").evaluate_all("xs=>xs.map(e=>{const r=e.getBoundingClientRect();return [r.width,r.height]})")
            if w<521: assert min(d[0] for d in dims)>=43.9 and min(d[1] for d in dims)>=43.9,dims
            assert_layout(page)
            page.locator("#level button[data-l=basic]").click()
            assert not page.locator("#side").is_visible()
            assert page.locator("#group").input_value()=="16/32"
            page.locator("#level button[data-l=adv]").click()
            assert page.locator("#meter").input_value()=="16/32"
            page.locator('button[data-tab="map"]').click()
            page.get_by_role("button",name="載入測試範例").click()
            page.locator(".rm-block").first.wait_for()
            original_bpm=page.locator("#bpm").input_value()
            min_ratio=100
            count=0
            for preset in ["auto","light","dark","forest","sky","rose","amber","custom-dark","custom-light"]:
                page.locator("#themeBtn").click()
                if preset.startswith("custom"):
                    bg,accent=("#111111","#000000") if preset=="custom-dark" else ("#ffffff","#ffffff")
                    page.locator("#themeBackground").fill(bg)
                    page.locator("#themeAccent").fill(accent)
                    page.locator("#themeCustomApply").click()
                else:
                    page.locator(f"#themeGrid button[data-theme-id={preset}]").click()
                page.locator("#themeClose").click()
                min_ratio=min(check_blocks(page),min_ratio)
                assert page.locator("#bpm").input_value()==original_bpm,(preset,original_bpm,page.locator("#bpm").input_value())
                count += 1
            assert_layout(page)
            page.reload(wait_until="domcontentloaded")
            assert page.locator("html").get_attribute("data-ui-theme")=="custom"
            page.locator("#themeBtn").click()
            page.locator("#themeReset").click()
            page.locator("#themeClose").click()
            assert page.locator("html").get_attribute("data-ui-theme") is None
            assert not errors, errors
            results.append(dict(viewport=[w,h],themes_checked=count,min_timeline_label_contrast=round(min_ratio,2),no_horizontal_overflow=True,advanced_16_32_preserved=True,min_accent_button_px=[round(min(d[0] for d in dims),1),round(min(d[1] for d in dims),1)],no_js_page_errors=True,network_external_blocked=True))
            ctx.close()
        browser.close()
finally:
    server.shutdown()
print(json.dumps(results,ensure_ascii=False,indent=2))
