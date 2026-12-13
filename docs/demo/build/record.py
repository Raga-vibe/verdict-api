import sys, time, json, shutil, os
from playwright.sync_api import sync_playwright
URL="http://127.0.0.1:8790/guard"
SCROLL="""([y,ms])=>new Promise(r=>{const s=scrollY,t0=performance.now();function f(t){const p=Math.min(1,(t-t0)/ms),e=p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2;scrollTo(0,s+(y-s)*e);p<1?requestAnimationFrame(f):r()}requestAnimationFrame(f)})"""
def top(pg,sel): return pg.evaluate(f"document.querySelector('{sel}').getBoundingClientRect().top+scrollY")
def sc(pg,y,ms=1400): pg.evaluate(SCROLL,[max(0,y),ms])
marks={}
def clip(name, fn):
    with sync_playwright() as p:
        b=p.chromium.launch()
        ctx=b.new_context(viewport={"width":1536,"height":864},record_video_dir="vid_"+name,record_video_size={"width":1536,"height":864})
        pg=ctx.new_page(); t0=time.time()
        pg.goto(URL); pg.wait_for_load_state("networkidle")
        marks[name]={"ready":time.time()-t0}
        fn(pg)
        marks[name]["end"]=time.time()-t0
        vp=pg.video.path(); ctx.close(); b.close()
        shutil.move(vp, f"{name}.webm"); shutil.rmtree("vid_"+name, ignore_errors=True)
def happy(pg):
    pg.wait_for_timeout(4000)
    sc(pg, top(pg,"#pick-h")-40, 1500); pg.wait_for_timeout(1500)
    pg.hover("#replay"); pg.wait_for_timeout(700); pg.click("#replay"); pg.wait_for_timeout(1800)
    pg.hover(".scn[data-id=seller]"); pg.wait_for_timeout(600); pg.click(".scn[data-id=seller]")
    pg.wait_for_timeout(6500)
    rt=top(pg,"table.rules"); sc(pg, rt-160, 4500); pg.wait_for_timeout(2500)
    sc(pg, rt+300, 4000); pg.wait_for_timeout(2500)
    g=pg.evaluate("document.querySelectorAll('table.rules')[1].getBoundingClientRect().top+scrollY")
    sc(pg, g-250, 2500); pg.wait_for_timeout(4500)
    v=top(pg,".verdict"); sc(pg, v-120, 2500); pg.wait_for_timeout(9000)
    sc(pg, v+330, 2500); pg.wait_for_timeout(9000)
def trap(pg, kind, hold):
    sc(pg, top(pg,"#pick-h")-40, 1200); pg.wait_for_timeout(500)
    pg.hover(f".scn[data-id={kind}]"); pg.wait_for_timeout(400); pg.click(f".scn[data-id={kind}]")
    pg.wait_for_selector(".verdict.in", timeout=60000); pg.wait_for_timeout(500)
    f=pg.evaluate("(()=>{const r=[...document.querySelectorAll('table.rules tr')].find(t=>t.querySelector('.bad'));return r?r.getBoundingClientRect().top+scrollY:0})()")
    if f: sc(pg, f-300, 1300); pg.wait_for_timeout(1800)
    v=top(pg,".verdict"); sc(pg, v-200, 1300); pg.wait_for_timeout(hold)
def fail(pg):
    sc(pg, top(pg,"#pick-h")-40, 10); pg.wait_for_timeout(1500)
    trap(pg,"payto",4000); trap(pg,"price",3500); trap(pg,"injection",4000)
def evid(pg):
    pg.wait_for_timeout(5500)
    sc(pg, top(pg,"#arena-h")-200, 2000); pg.wait_for_timeout(6000)
for n in sys.argv[1:]:
    clip(n, {"happy":happy,"fail":fail,"evid":evid}[n])
json.dump(marks, open("marks_"+"_".join(sys.argv[1:])+".json","w")); print(marks)
