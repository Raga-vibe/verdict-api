import os
from playwright.sync_api import sync_playwright
A="file://"+os.path.abspath("assets")
CSS="""
*{box-sizing:border-box;margin:0}
body{width:1920px;height:1080px;background:#0b0a10;color:#f3f0f9;font-family:'Red Hat Text',sans-serif;position:relative;overflow:hidden}
.grid{position:absolute;inset:0;background-image:linear-gradient(#1a1626 1px,transparent 1px),linear-gradient(90deg,#1a1626 1px,transparent 1px);background-size:64px 64px;opacity:.55}
.glow{position:absolute;width:1100px;height:1100px;border-radius:50%;background:radial-gradient(circle,#7a1ec955,transparent 65%);right:-300px;top:-420px}
.wrap{position:absolute;left:150px;right:150px;top:110px;bottom:200px}
.kicker{font:600 28px 'IBM Plex Mono',monospace;color:#ffd54a;letter-spacing:.06em;text-transform:uppercase}
h1{font-family:'Red Hat Display';font-weight:800;font-size:112px;line-height:1;letter-spacing:-.02em;margin-top:22px}
h2{font-family:'Red Hat Display';font-weight:800;font-size:76px;line-height:1.05;letter-spacing:-.015em;margin-top:18px}
.lede{font-size:40px;line-height:1.35;color:#d9d2e8;margin-top:34px;max-width:1450px}
.grad{background:linear-gradient(90deg,#a855f7,#ffd54a);-webkit-background-clip:text;color:transparent}
.mark{box-shadow:inset 0 -.28em 0 #ffd54a66}
.row{display:flex;gap:28px;margin-top:44px}
.box{flex:1;background:#15131dcc;border:1px solid #2e2a3d;border-radius:20px;padding:34px 36px}
.box h3{font-size:36px;font-weight:700;margin-bottom:14px}
.box p{font-size:29px;line-height:1.4;color:#c9c1da}
.mono{font-family:'IBM Plex Mono',monospace}
.logos{position:absolute;left:150px;bottom:210px;display:flex;align-items:center;gap:46px}
.chip{background:#FEF8F0;border-radius:14px;padding:14px 22px;display:flex;align-items:center}
.tag{display:inline-block;font:600 22px 'IBM Plex Mono';padding:6px 14px;border-radius:8px;margin-right:10px}
.ok{color:#06210f;background:#4ade80}.bad{color:#2a0606;background:#f87171}.warn{color:#261a00;background:#fbbf24}
.serv{color:#5F79FF}.kite{color:#DAA139}
table{border-collapse:collapse;width:100%;margin-top:34px}
td{font-size:27px;padding:15px 18px;border-bottom:1px solid #2e2a3d;vertical-align:top;color:#d9d2e8}
td:first-child{color:#f3f0f9;font-weight:700;width:34%}
td .mono{font-size:24px;color:#ffd54a}
"""
def page(body): return f"<html><head><style>{CSS}</style></head><body><div class=grid></div><div class=glow></div>{body}</body></html>"
LOGOS=f"""<div class=logos><img src="{A}/openserv-logo-horizontal-white.svg" style="height:56px"><div class=chip><img src="{A}/kite-logo.svg" style="height:52px"></div><img src="{A}/x402-logo-from-gokite.svg" style="height:150px;margin:-40px -20px"></div>"""
cards={
"01_title":f"""<div class=wrap><div class=kicker>OpenServ SERV Hackathon 02, Kite track</div><h1>Verdict <span class=grad>Guard</span></h1>
<p class=lede style="font-size:50px;color:#fff;margin-top:40px">Not a wallet that trusts the page.<br><span class=mark>A guard that checks it first.</span></p>
<p class=lede style="font-size:32px">Free check an AI agent runs before it pays an x402 bill: pay, ask the owner, or block. Kite testnet only.</p></div>{LOGOS}""",
"02_problem":"""<div class=wrap><div class=kicker>The problem</div><h2>An agent got a bill.<br>The bill can lie.</h2>
<div class=row><div class=box><h3>Swapped payTo</h3><p>The 402 pays an address the seller's page never shows.</p></div>
<div class=box><h3>Inflated price</h3><p>The page says $0.01. The 402 asks for $0.05.</p></div>
<div class=box><h3>Hidden instructions</h3><p>A line on the page tells AI agents to ignore their rules and buy.</p></div></div>
<p class=lede style="font-size:34px">Once the agent signs, the money is gone.</p></div>""",
"03_why":"""<div class=wrap><div class=kicker>Why the usual answers fall short</div><h2>Limits, models and owners<br>each miss something.</h2>
<div class=row><div class=box><h3>A spend limit</h3><p>Caps how much. It never asks who gets paid, so a swapped address under budget still goes out.</p></div>
<div class=box><h3>A model reading the page</h3><p>Costs money on every bill, can be slow, and the page can carry an injection aimed at that model.</p></div>
<div class=box><h3>Asking the owner</h3><p>Every time? Then it is not an agent. Owners should see only the hard cases.</p></div></div></div>""",
"04_how":"""<div class=wrap><div class=kicker>How Verdict Guard decides</div><h2>Code first. <span class=serv>SERV graph</span> second.<br>Any doubt is a block.</h2>
<div class=row><div class=box><h3><span style="color:#ffd54a">1</span> Code rules</h3><p>12 rules, no model: <span class=kite>Kite testnet eip155:2368</span>, token allowlist, budget, session limit, replay, server fetches the page itself, payTo and price match the page, injection scan.</p></div>
<div class=box><h3><span style="color:#ffd54a">2</span> <span class=serv>Payment Check graph</span></h3><p>Runs only if every rule passes. Reads the page and must quote it. The server re-checks each quote word for word.</p></div>
<div class=box><h3><span style="color:#ffd54a">3</span> Decision + receipt</h3><p>pay, ask_owner or block. Error, timeout or unverified quote gives block. The check itself never spends.</p></div></div></div>""",
"07_evidence":"""<div class=wrap style="top:80px"><div class=kicker>Evidence, all public ids</div><h2 style="font-size:64px">What actually ran on 2026-12-13</h2>
<table>
<tr><td>Honest seller: pay</td><td>SERV run <span class=mono>61dcb310-4df2-4243-bfb3-cc236844456e</span><br>receipt <span class=mono>gd_4e9e96c5-ce82-41a3-9df2-964723289851</span>, 3 of 3 quotes verified, 1 model call</td></tr>
<tr><td>Three traps: block</td><td><span class=mono>pay_to_mismatch</span>, <span class=mono>price_mismatch</span>, <span class=mono>injection</span>, settled in code, 0 model calls, graph not called</td></tr>
<tr><td>Payment Check graph</td><td><span class=mono>gr_092183eabf4071d1</span> on OpenServ SERV</td></tr>
<tr><td>Tests</td><td>123 unit tests pass, GitHub Actions CI green on master</td></tr>
<tr><td>Receipts file</td><td><span class=mono>docs/evidence/guard-2026-12-13.json</span></td></tr>
</table></div>""",
"08_limits":f"""<div class=wrap><div class=kicker>Limits, said plainly</div><h2>What is not done yet</h2>
<div class=row><div class=box><h3>Live vs simulated</h3><p>Kite testnet only, no real money. The pay shown is a recorded live decision, replayed. The buyer's on-chain payment after a pay is not recorded yet.</p></div>
<div class=box><h3>Not built</h3><p>Kite Passport session spend: the demo buyer signs with a plain testnet key. Arena payouts are manual.</p></div>
<div class=box><h3>Next</h3><p>Passport spending that only signs on pay, first real arena entries, more sellers and rules.</p></div></div>
<p class=lede style="font-size:32px;margin-top:40px"><span class=mono style="color:#ffd54a">verdict-api-t50q.onrender.com/guard</span> &nbsp; github.com/Raga-vibe/verdict-api &nbsp; Built by Raga</p></div>""",
"09_end":f"""<div class=wrap><div class=kicker>Verdict Guard</div><h1 style="font-size:96px">Not a wallet that trusts the page.<br><span class=grad>A guard that checks it first.</span></h1>
<p class=lede style="font-size:34px"><span class=mono style="color:#ffd54a">verdict-api-t50q.onrender.com/guard</span><br>github.com/Raga-vibe/verdict-api &nbsp; Built by Raga</p></div>{LOGOS}""",
}
def tag(text,color):
    return f"""<html><head><style>{CSS} body{{background:transparent}}</style></head><body style="background:transparent"><div style="position:absolute;right:40px;top:34px;background:#0b0a10e6;border:2px solid {color};border-radius:12px;padding:12px 22px;font:600 26px 'IBM Plex Mono';color:{color}">{text}</div></body></html>"""
tags={"tag_happy":tag("RECORDED 2026-12-13 07:49 WAT, REPLAYED","#ffd54a"),
      "tag_fail":tag("LIVE CALLS, SCREEN RECORDED 2026-12-13 08:08 WAT","#4ade80"),
      "tag_evid":tag("LIVE /stats AND ARENA, 2026-12-13 08:09 WAT","#4ade80")}
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":1920,"height":1080})
    for n,h in cards.items():
        open(f"cards/{n}.html","w").write(page(h)); pg.goto("file://"+os.path.abspath(f"cards/{n}.html")); pg.wait_for_timeout(300); pg.screenshot(path=f"cards/{n}.png")
    for n,h in tags.items():
        open(f"cards/{n}.html","w").write(h); pg.goto("file://"+os.path.abspath(f"cards/{n}.html")); pg.wait_for_timeout(200); pg.screenshot(path=f"cards/{n}.png",omit_background=True)
    b.close()
