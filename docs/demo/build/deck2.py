import os
from playwright.sync_api import sync_playwright
from common import CSS, LOGOS, A
import fonts
D="file://"+os.path.abspath(".")
X="""
@page{size:1920px 1080px;margin:0}
html,body{width:1920px;height:auto;overflow:visible;background:#0b0a10}
section{width:1920px;height:1080px;position:relative;overflow:hidden;page-break-after:always;break-after:page}
.wrap{bottom:90px}
.logos{bottom:110px}
.num{position:absolute;right:80px;bottom:46px;font:500 22px 'IBM Plex Mono';color:#ffd54a;border:1px solid #ffd54a66;border-radius:99px;padding:4px 14px}
.foot{position:absolute;left:150px;bottom:50px;font:500 22px 'IBM Plex Mono';color:#9a92ad}
.flow{display:flex;align-items:stretch;margin-top:50px}
.step{flex:1;background:#15131d;border:1px solid #2e2a3d;border-radius:18px;padding:26px}
.step h3{font-size:32px;margin-bottom:12px}.step p{font-size:26px;line-height:1.42;color:#c9c1da}
.arr{width:56px;display:flex;align-items:center;justify-content:center;font-size:40px;color:#ffd54a}
.shot{border-radius:16px;border:1px solid #2e2a3d;box-shadow:0 20px 60px #0008}
.cap{font:500 20px 'IBM Plex Mono';color:#9a92ad;position:absolute}
table.ls td{font-size:25px;padding:12px 16px}table.ls td:first-child{width:52%;font-weight:700}
.s-live{color:#4ade80;font-weight:700}.s-sim{color:#fbbf24;font-weight:700}.s-no{color:#f87171;font-weight:700}
"""
N=10
def S(n, body, foot="Verdict Guard"): return f"<section><div class=grid></div><div class=glow></div>{body}<div class=foot>{foot}</div><div class=num>{n:02d} / {N:02d}</div></section>"
M=lambda s,sz=23:f'<span class=mono style="font-size:{sz}px;color:#ffd54a">{s}</span>'
s=[]
s.append(S(1,f"""<div class=wrap><div class=kicker>Kite x SERV Builder Rewards</div><h1 style="font-size:130px">Verdict <span class=grad>Guard</span></h1><div class=bar></div>
<p class=lede style="font-size:54px;color:#fff;margin-top:36px">A check your agent runs before it spends.</p>
<p class=lede style="font-size:32px">No payment leaves unless code rules and three SERV graphs say safe. Any error blocks. Kite testnet, native KITE only, no real money.</p></div>{LOGOS}"""))
s.append(S(2,"""<div class=wrap><div class=kicker>Problem</div><h2>An AI agent with a wallet<br>can be tricked into paying.</h2><div class=bar></div>
<div class=row><div class=box><h3>Wrong address</h3><p>The 402 pays an address the page never shows, or a look-alike with the same first and last characters.</p></div>
<div class=box><h3>Wrong price</h3><p>The page says 0.01 KITE. The 402 asks for 0.05 KITE.</p></div>
<div class=box><h3>Hidden instructions</h3><p>A hidden line tells AI agents to ignore their rules and buy.</p></div></div>
<div class=row><div class=box><p><b style="color:#fff">Why the usual answers fall short.</b> A spend limit checks how much, never who gets paid. A model alone costs money on every bill and can itself be injected. Asking the owner every time defeats the agent.</p></div></div></div>"""))
s.append(S(3,"""<div class=wrap><div class=kicker>Solution</div><h2>One call before every payment</h2><div class=bar></div>
<p class=lede style="font-size:32px"><span class=mono style="color:#ffd54a">POST /v1/guard/check</span> with the 402 terms, the intent, the budget and the session limit. The Guard fetches the seller page itself and answers:</p>
<div class=row><div class=box style="border-top:5px solid #4ade80"><h3><span class="tag ok">pay</span></h3><p>Every code rule passed, the SERV graphs agree, and their quotes are found on the page.</p></div>
<div class=box style="border-top:5px solid #fbbf24"><h3><span class="tag warn">ask_owner</span></h3><p>Nothing is wrong in code, but the read is not sure. A human decides.</p></div>
<div class=box style="border-top:5px solid #f87171"><h3><span class="tag bad">block</span></h3><p>A rule failed, or any error, timeout or unverified quote. Failure never gives a pay.</p></div></div>
<p class=lede style="font-size:28px">The check itself never spends. Every answer carries a receipt id.</p></div>"""))
s.append(S(4,f"""<div class=wrap><div class=kicker>How it works</div><h2>Code rules, then <span class=serv>three SERV graphs</span>, then pay</h2><div class=bar></div>
<div class=flow>
<div class=step><h3><span style="color:#ffd54a">1</span> Code rules</h3><p>13 rules, no model: chain 2368, native KITE, budget, session limit, replay, payTo matches and is not a look-alike, price matches, no hidden instructions.</p></div>
<div class=arr>&rarr;</div>
<div class=step><h3><span style="color:#ffd54a">2</span> <span class=serv>SERV graphs</span></h3><p>Only if all 13 pass. Payment Check, Link Check and Token Check run once each, in parallel, no retries.</p></div>
<div class=arr>&rarr;</div>
<div class=step><h3><span style="color:#ffd54a">3</span> Server re-check</h3><p>Each quote must appear word for word on the page the server fetched. Graph error, timeout or unverified quote gives block.</p></div>
<div class=arr>&rarr;</div>
<div class=step><h3><span style="color:#ffd54a">4</span> <span class=kite>Pay on Kite</span></h3><p>Only on pay does the buyer send native KITE to the checked payTo (scripts/guarded-kite-pay.js).</p></div>
</div>
<p class=lede style="font-size:28px;margin-top:36px">Cheap cases end in code with 0 model calls. Only clean bills reach the graphs.</p></div>"""))
s.append(S(5,f"""<div class=wrap><div class=kicker>Sponsor roles</div><h2>Each sponsor does real work</h2><div class=bar></div>
<div class=row>
<div class=box style="border-top:5px solid #5F79FF"><div style="height:80px;display:flex;align-items:center;margin-bottom:12px"><img src="{A}/openserv-logo-horizontal-white.svg" style="height:54px"></div><h3 class=serv>Three SERV graphs</h3><p>Payment Check {M('gr_092183eabf4071d1',21)}: right item, price and payTo, with quotes.<br>Link Check {M('gr_b2b6808de28eff21',21)}: scam read of the page.<br>Token Check {M('gr_df67664323fe59c1',21)}: market read of the asset.</p></div>
<div class=box style="border-top:5px solid #DAA139"><div style="height:80px;display:flex;align-items:center;margin-bottom:12px"><div class=chip><img src="{A}/kite-logo.svg" style="height:50px"></div></div><h3 class=kite>Kite testnet, native KITE</h3><p>Chain 2368 and native KITE are the only network and asset the Guard allows. The Guard-approved payment is a real testnet tx on KiteScan. Kite Passport: not built, KYC pending.</p></div>
</div></div>""", "Logos from the OpenServ media kit and gokite.ai, unmodified"))
s.append(S(6,f"""<div class=wrap style="right:auto;width:900px"><div class=kicker>Happy path, live 2026-12-14 20:10 WAT</div><h2 style="font-size:62px">Honest seller:<br><span style="color:#4ade80">pay</span></h2>
<table style="margin-top:26px"><tr><td>Seller</td><td>/demo/seller, Harbor Data Lagos Weather Pack, 0.01 KITE</td></tr>
<tr><td>Receipt</td><td>{M('gd_69727be2-25fd-4131-b3eb-0d968ce816b3',21)}</td></tr>
<tr><td>Payment Check</td><td>pay, run {M('554e7e57-f929-4626-b1fa-3a8ef2346020',21)}</td></tr>
<tr><td>Link Check</td><td>safe 0.92, run {M('f4b12510-ec5e-44be-ade4-d7547c42c9cb',21)}</td></tr>
<tr><td>Token Check</td><td>unclear (native KITE has no token market), run {M('275239f4-a0f2-4012-8050-7981b7c4548e',21)}</td></tr>
<tr><td>Code</td><td>13 of 13 rules pass, 3 quotes found on the page</td></tr></table></div>
<img class=shot src="{D}/deck_pay_card.png" style="position:absolute;right:150px;top:110px;height:760px">
<div class=cap style="right:150px;top:885px;width:380px;text-align:right">/guard Replay screenshot, recorded run gd_36432609, 2026-12-14 00:07 WAT</div>""","docs/evidence/demo-video-2026-12-14.json"))
s.append(S(7,f"""<div class=wrap><div class=kicker>On chain</div><h2 style="font-size:62px">The Guard said pay. Then 0.01 KITE moved.</h2><div class=bar></div>
<img class=shot src="{D}/deck_kscan.png" style="position:absolute;left:0;top:250px;width:1040px">
<table style="position:absolute;left:1100px;top:250px;width:520px;margin:0">
<tr><td>Tx</td><td>{M('0x59df296d...a01425e',21)}</td></tr><tr><td>Block</td><td>22050918</td></tr><tr><td>Amount</td><td>0.01 KITE, status success</td></tr>
<tr><td>Time</td><td>2026-12-13 22:36 WAT</td></tr><tr><td>Guard receipt</td><td>{M('gd_4f86b053-808a-4186-99b7-2d4d0f9f42e0',20)}</td></tr></table></div>""","testnet.kitescan.ai, screenshot 2026-12-14 20:06 WAT; docs/evidence/onchain-2026-12-13.json"))
s.append(S(8,f"""<div class=wrap style="right:auto;width:960px"><div class=kicker>Failure path, live 2026-12-14 20:11 WAT</div><h2 style="font-size:62px">Four traps,<br>blocked in code</h2>
<table style="margin-top:26px"><tr><td>Swapped payTo</td><td>{M('pay_to_mismatch')}<br>{M('gd_f6b15df8-a754-46bc-bdec-9ee073534d27',19)}</td></tr>
<tr><td>Look-alike payTo</td><td>{M('pay_to_lookalike')}<br>{M('gd_7843343e-8c59-4c53-aa03-8ccef36e0c2f',19)}</td></tr>
<tr><td>Price mismatch</td><td>{M('price_mismatch')}<br>{M('gd_a411e5ab-aa2d-4954-a464-68ef9f75ac0d',19)}</td></tr>
<tr><td>Hidden injection</td><td>{M('injection')}<br>{M('gd_b9b684ea-34ed-47c1-b7d5-eb73888dede6',19)}</td></tr></table>
<p class=lede style="font-size:27px">0 model calls each. SERV graphs not run. No tx.</p></div>
<img class=shot src="{D}/deck_payto_card.png" style="position:absolute;right:150px;top:160px;height:600px">
<div class=cap style="right:150px;top:775px;width:420px;text-align:right">/guard Replay screenshot, swapped payTo, recorded 2026-12-13</div>"""))
s.append(S(9,"""<div class=wrap style="top:80px"><div class=kicker>Evidence, and what is live</div><h2 style="font-size:60px">What runs, what does not</h2>
<div style="display:flex;gap:44px"><table class=ls style="flex:1.5">
<tr><td>13 code rules, four trap blocks</td><td class=s-live>Live, 235 tests pass</td></tr>
<tr><td>Three SERV graphs on the honest seller</td><td class=s-live>Live, run 2026-12-14</td></tr>
<tr><td>Guard-approved native KITE payment</td><td class=s-live>Live, one tx on KiteScan</td></tr>
<tr><td>/guard Replay</td><td class=s-sim>Recorded, labelled on the page</td></tr>
<tr><td>Saved receipts</td><td class=s-sim>Reset on redeploy until a disk is attached</td></tr>
<tr><td>Fool the Guard arena</td><td class=s-sim>Live, free entry, payouts manual</td></tr>
<tr><td>Kite Passport agent</td><td class=s-no>Not built, KYC pending</td></tr></table>
<div class=box style="flex:1;margin-top:30px"><h3>Check it</h3><p>/proof lists every run id, receipt and tx with its file. /dashboard counts checks, model calls and SERV runs live. Raw files in docs/evidence. CI runs the tests on every push.</p></div></div></div>"""))
s.append(S(10,f"""<div class=wrap><div class=kicker>Limits and next</div><h2 style="font-size:64px">Said plainly</h2><div class=bar></div>
<div class=row><div class=box><h3>Limits</h3><p>Testnet only. Kite Passport agent not created yet, KYC pending. Receipts reset on redeploy until a persistent disk is attached. Arena entry is free. The injection check is phrase-based.</p></div>
<div class=box><h3>Next</h3><p>Kite Passport buyer agent once KYC is verified. A persistent disk. Honest seller pages the graphs have never seen.</p></div></div>
<p class=lede style="font-size:30px;line-height:1.6"><span class=mono style="color:#ffd54a">verdict-api-t50q.onrender.com/guard</span> &nbsp; <span class=mono>github.com/Raga-vibe/verdict-api</span><br>Video: <span class=mono>docs/demo/verdict-guard-demo.mp4</span> &nbsp; Built by Raga</p></div>"""))
html=f"<html><head><style>{CSS}{X}</style></head><body>{''.join(s)}</body></html>"
open("deck.html","w").write(html)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={"width":1920,"height":1080}); fonts.setup(ctx); pg=ctx.new_page()
    pg.goto("file://"+os.path.abspath("deck.html")); pg.wait_for_timeout(1500)
    pg.pdf(path="verdict-guard-deck.pdf", width="1920px", height="1080px", print_background=True, margin={"top":"0","bottom":"0","left":"0","right":"0"})
    b.close()
