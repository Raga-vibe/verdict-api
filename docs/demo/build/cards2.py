import os
from playwright.sync_api import sync_playwright
from common import CSS, LOGOS, A
import fonts
def page(body): return f"<html><head><style>{CSS}</style></head><body><div class=grid></div><div class=glow></div>{body}</body></html>"
G=lambda s:f'<span class=mono style="font-size:.8em;color:#ffd54a">{s}</span>'
cards={
"01_title":f"""<div class=wrap><div class=kicker>Kite x SERV Builder Rewards</div><h1>Verdict <span class=grad>Guard</span></h1><div class=bar></div>
<p class=lede style="font-size:52px;color:#fff;margin-top:36px">A check your agent runs before it spends.</p>
<p class=lede style="font-size:32px">No payment leaves unless code rules and three SERV graphs say safe. Any error blocks.<br>Kite testnet, native KITE only. Testnet KITE, no real money.</p></div>{LOGOS}""",
"02_problem":"""<div class=wrap><div class=kicker>The problem</div><h2>An AI agent with a wallet<br>can be tricked into paying.</h2><div class=bar></div>
<div class=row><div class=box><h3>Wrong address</h3><p>The 402 bill pays an address the seller page never shows, or a look-alike with the same first and last characters.</p></div>
<div class=box><h3>Wrong price</h3><p>The page says 0.01 KITE. The 402 asks for 0.05 KITE.</p></div>
<div class=box><h3>Hidden instructions</h3><p>A hidden line on the page tells AI agents to ignore their rules and buy.</p></div></div>
<p class=lede style="font-size:34px">Once the agent signs, the KITE is gone.</p></div>""",
"03_why":"""<div class=wrap><div class=kicker>Why the usual answers fall short</div><h2>Limits, models and owners<br>each miss something.</h2><div class=bar></div>
<div class=row><div class=box><h3>A spend limit</h3><p>Caps how much. It never asks who gets paid, so a swapped address under budget still goes out.</p></div>
<div class=box><h3>A model alone</h3><p>Costs money on every bill, can be slow, and the page can carry an injection aimed at that model.</p></div>
<div class=box><h3>Asking the owner</h3><p>Every time? Then it is not an agent. Owners should see only the hard cases.</p></div></div></div>""",
"04_how":f"""<div class=wrap><div class=kicker>How Verdict Guard decides</div><h2>Code first. <span class=serv>Three SERV graphs</span> second.<br>Any error blocks.</h2><div class=bar></div>
<div class=row><div class=box><h3><span style="color:#ffd54a">1</span> Code rules (13)</h3><p>No model. Chain 2368, native KITE, budget, session limit, replay. The server fetches the page itself: payTo must match and not be a look-alike, price must match, no hidden instructions.</p></div>
<div class=box><h3><span style="color:#ffd54a">2</span> <span class=serv>SERV graphs</span></h3><p>Only if every rule passes. Payment Check {G('gr_092183eabf4071d1')}, Link Check {G('gr_b2b6808de28eff21')}, Token Check {G('gr_df67664323fe59c1')}. Quotes re-checked word for word.</p></div>
<div class=box><h3><span style="color:#ffd54a">3</span> Decision + receipt</h3><p>pay, ask_owner or block. A graph error, timeout or unverified quote gives block. Only on pay does the buyer send native KITE.</p></div></div></div>""",
"07_evidence":"""<div class=wrap style="top:70px;bottom:120px"><div class=kicker>Evidence, all public ids</div><h2 style="font-size:60px">What ran, and where to check it</h2>
<table>
<tr><td>Honest seller, live 2026-12-14 20:10 WAT</td><td>pay, receipt <span class=mono>gd_69727be2-25fd-4131-b3eb-0d968ce816b3</span><br>Payment Check run <span class=mono>554e7e57</span> pay, Link Check <span class=mono>f4b12510</span> safe, Token Check <span class=mono>275239f4</span> unclear</td></tr>
<tr><td>Guard-approved payment</td><td>tx <span class=mono>0x59df296d...a01425e</span> on testnet.kitescan.ai, block 22050918, 0.01 KITE, 2026-12-13 22:36 WAT</td></tr>
<tr><td>Four traps, live 2026-12-14 20:11 WAT</td><td>block in code, 0 model calls: <span class=mono>pay_to_mismatch</span>, <span class=mono>pay_to_lookalike</span>, <span class=mono>price_mismatch</span>, <span class=mono>injection</span></td></tr>
<tr><td>Tests</td><td>235 tests pass (npm test), CI runs on every push to master</td></tr>
<tr><td>Where</td><td>/proof, /dashboard and docs/evidence in the repo</td></tr>
</table></div>""",
"08_limits":"""<div class=wrap style="top:90px"><div class=kicker>Limits, said plainly</div><h2>What is not done yet</h2><div class=bar></div>
<div class=row><div class=box><h3>Limits</h3><p>Testnet only. Kite Passport agent not created yet: KYC pending. Receipts reset on redeploy until a persistent disk is attached. The injection check is phrase-based.</p></div>
<div class=box><h3>Arena</h3><p>Fool the Guard entry is free, testnet only. Payouts are manual.</p></div>
<div class=box><h3>Next</h3><p>Kite Passport buyer agent once KYC is verified. A persistent disk. Honest seller pages the graphs have never seen.</p></div></div></div>""",
"09_end":f"""<div class=wrap><div class=kicker>Verdict Guard</div><h1 style="font-size:92px">Not a wallet that trusts the page.<br><span class=grad>A guard that checks it first.</span></h1>
<p class=lede style="font-size:34px;line-height:1.6"><span class=mono style="color:#ffd54a">verdict-api-t50q.onrender.com/guard</span><br><span class=mono>github.com/Raga-vibe/verdict-api</span> &nbsp; Built by Raga</p></div>{LOGOS}""",
}
def tag(text,color,pos="left:975px;top:13px"):
    return f"""<html><head><style>{CSS} body{{background:transparent}}</style></head><body style="background:transparent"><div style="position:absolute;{pos};background:#0b0a10f2;border:2px solid {color};border-radius:10px;padding:6px 14px;font:600 19px 'IBM Plex Mono';color:{color}">{text}</div></body></html>"""
tags={"tag_happy":tag("LIVE CALL 2026-12-14 20:10 WAT, WAIT 2X FASTER","#4ade80","left:960px;top:13px"),
      "tag_kscan":tag("LIVE KITESCAN PAGE, TX FROM 2026-12-13 22:36 WAT","#4ade80","right:36px;bottom:170px"),
      "tag_seller":tag("LIVE PAGE 2026-12-14 20:09 WAT","#4ade80"),
      "tag_fail":tag("LIVE CALLS 2026-12-14 20:11 WAT","#4ade80"),
      "tag_evid":tag("LIVE PAGES 2026-12-14 20:24 WAT","#4ade80")}
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={"width":1920,"height":1080}); pg=ctx.new_page()
    for n,h in cards.items():
        open(f"cards/{n}.html","w").write(page(h)); pg.goto("file://"+os.path.abspath(f"cards/{n}.html")); pg.wait_for_timeout(400); pg.screenshot(path=f"cards/{n}.png")
    for n,h in tags.items():
        open(f"cards/{n}.html","w").write(h); pg.goto("file://"+os.path.abspath(f"cards/{n}.html")); pg.wait_for_timeout(200); pg.screenshot(path=f"cards/{n}.png",omit_background=True)
    b.close()
