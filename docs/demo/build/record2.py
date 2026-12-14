# Records live clips of https://verdict-api-t50q.onrender.com via local pass-through proxy.
import sys, time, json, shutil, datetime
from playwright.sync_api import sync_playwright
import netroute, fonts
B="http://127.0.0.1:8790"
SCROLL="""([y,ms])=>new Promise(r=>{const s=scrollY,t0=performance.now();function f(t){const p=Math.min(1,(t-t0)/ms),e=p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2;scrollTo(0,s+(y-s)*e);p<1?requestAnimationFrame(f):r()}requestAnimationFrame(f)})"""
def top(pg,sel): return pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');return e?e.getBoundingClientRect().top+scrollY:0}})()")
def sc(pg,y,ms=1400): pg.evaluate(SCROLL,[max(0,y),ms])
marks={}; responses=[]
def now(): return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=1))).strftime("%Y-%m-%d %H:%M:%S WAT")
def clip(name, fn):
    with sync_playwright() as p:
        b=p.chromium.launch()
        ctx=b.new_context(viewport={"width":1536,"height":864},record_video_dir="vid_"+name,record_video_size={"width":1536,"height":864})
        (netroute if name=='kscan' else fonts).setup(ctx)
        pg=ctx.new_page(); t0=time.time(); m={"started":now()}
        def onresp(r):
            if "/v1/guard/check" in r.url:
                try: responses.append({"at":now(),"clip":name,"status":r.status,"request":r.request.post_data_json,"response":r.json()})
                except Exception as e: responses.append({"at":now(),"clip":name,"error":str(e)})
        pg.on("response", onresp)
        m["t"]=lambda k: m.__setitem__(k, round(time.time()-t0,2))
        fn(pg,m); m["end"]=round(time.time()-t0,2); del m["t"]; marks[name]=m
        vp=pg.video.path(); ctx.close(); b.close()
        shutil.move(vp, f"{name}.webm"); shutil.rmtree("vid_"+name, ignore_errors=True)
def guard_open(pg):
    pg.goto(B+"/guard", wait_until="networkidle", timeout=90000); pg.wait_for_timeout(800)
def run(pg,m,kind,timeout):
    with pg.expect_response(lambda r:"/v1/guard/check" in r.url, timeout=timeout):
        pg.hover(f".scn[data-id={kind}]"); pg.wait_for_timeout(400); m["t"](kind+"_click"); pg.click(f".scn[data-id={kind}]")
    m["t"](kind+"_resp"); pg.wait_for_selector("#out .ac.decided", timeout=30000); pg.wait_for_timeout(1500)
def happy(pg,m):
    pg.goto(B+"/demo/seller", wait_until="networkidle"); m["t"]("seller_page"); pg.wait_for_timeout(5500)
    sc(pg,250,1500); pg.wait_for_timeout(2500)
    guard_open(pg); m["t"]("guard"); pg.wait_for_timeout(1500)
    sc(pg, top(pg,"#pick-h")-40, 1500); pg.wait_for_timeout(1000)
    run(pg,m,"seller",240000)
    pg.wait_for_timeout(5000)   # request + answer card
    dt=top(pg,"table.dt"); sc(pg, dt-80, 2500); pg.wait_for_timeout(3000)
    s=pg.evaluate("(()=>{const r=[...document.querySelectorAll('table.dt td.stage.serv')][0];return r?r.getBoundingClientRect().top+scrollY:0})()")
    sc(pg, s-260, 3500); pg.wait_for_timeout(7000)
    a=top(pg,".ac.decided"); sc(pg, a-140, 2500); pg.wait_for_timeout(5000); m["t"]("happy_done")
def kscan(pg,m):
    pg.goto("https://testnet.kitescan.ai/tx/0x59df296db9a190e75cc9d5b687102d65e93832af408d7a7e5d249ad83a01425e", wait_until="domcontentloaded", timeout=90000)
    pg.wait_for_selector("text=Success", timeout=60000); m["t"]("ks_ready"); pg.wait_for_timeout(7000)
    sc(pg,250,2000); pg.wait_for_timeout(6000)
def fail(pg,m):
    guard_open(pg); sc(pg, top(pg,"#pick-h")-40, 800); m["t"]("ready"); pg.wait_for_timeout(1500)
    for k in ["payto","lookalike","price","injection"]:
        if k!="payto": sc(pg, top(pg,"#pick-h")-40, 1000); pg.wait_for_timeout(300)
        run(pg,m,k,90000)
        a=top(pg,".ac.decided"); sc(pg, a-160, 1200); pg.wait_for_timeout(2600)
        f=pg.evaluate("(()=>{const r=[...document.querySelectorAll('table.dt tr.row')].find(t=>t.querySelector('td.res.bad, td.res.fail, td.res.block'));return r?r.getBoundingClientRect().top+scrollY:0})()")
        if f: sc(pg, f-420, 1200); pg.wait_for_timeout(2800)
        m["t"](k+"_done")
def evid(pg,m):
    pg.goto(B+"/proof", wait_until="networkidle", timeout=90000); m["t"]("proof"); pg.wait_for_timeout(4500)
    sc(pg, top(pg,"h2")-60, 2000); pg.wait_for_timeout(4000)
    k=pg.evaluate("(()=>{const h=[...document.querySelectorAll('h2')].find(e=>/KiteScan/.test(e.textContent));return h?h.getBoundingClientRect().top+scrollY:0})()")
    sc(pg,k-80,2000); pg.wait_for_timeout(4000)
    pg.goto(B+"/dashboard", wait_until="networkidle", timeout=90000); m["t"]("dash"); pg.wait_for_timeout(3500)
    sc(pg, 520, 2000); pg.wait_for_timeout(6000)
fns={"happy":happy,"kscan":kscan,"fail":fail,"evid":evid}
for n in sys.argv[1:]: clip(n, fns[n])
tag="_".join(sys.argv[1:])
json.dump(marks, open(f"marks_{tag}.json","w"), indent=1); json.dump(responses, open(f"responses_{tag}.json","w"), indent=1)
print(json.dumps(marks))
for r in responses:
    x=r.get("response",{}); print(r["clip"], r["at"], x.get("decision"), x.get("rule"), x.get("path"), (x.get("receipt") or {}).get("id"))
