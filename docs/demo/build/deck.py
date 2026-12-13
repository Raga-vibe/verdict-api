import os, re
from playwright.sync_api import sync_playwright
exec(open("cards.py").read().split("def page(")[0].split("cards={")[0])  # CSS, A, LOGOS? (LOGOS defined after)
A="file://"+os.path.abspath("assets"); D="file://"+os.path.abspath(".")
LOGOS=f"""<div class=logos><img src="{A}/openserv-logo-horizontal-white.svg" style="height:56px"><div class=chip><img src="{A}/kite-logo.svg" style="height:52px"></div><img src="{A}/x402-logo-from-gokite.svg" style="height:150px;margin:-40px -20px"></div>"""
X="""
@page{size:1920px 1080px;margin:0}
html,body{width:1920px;height:auto;overflow:visible;background:#0b0a10}
section{width:1920px;height:1080px;position:relative;overflow:hidden;page-break-after:always;break-after:page}
.wrap{bottom:90px}
.logos{bottom:100px}
.grad{background:none!important;-webkit-background-clip:border-box!important;background-clip:border-box!important;color:#ffd54a!important}
.mark{box-shadow:none;border-bottom:4px solid #ffd54a99}
.num{position:absolute;right:80px;bottom:50px;font:500 22px 'IBM Plex Mono';color:#9a92ad}
.foot{position:absolute;left:150px;bottom:50px;font:500 22px 'IBM Plex Mono';color:#9a92ad}
.flow{display:flex;align-items:stretch;gap:0;margin-top:56px}
.step{flex:1;background:#15131d;border:1px solid #2e2a3d;border-radius:18px;padding:26px 26px}
.step h3{font-size:34px;margin-bottom:12px}.step p{font-size:27px;line-height:1.4;color:#c9c1da}
.arr{width:56px;display:flex;align-items:center;justify-content:center;font-size:40px;color:#ffd54a}
.shot{border-radius:16px;border:1px solid #2e2a3d;box-shadow:0 20px 60px #0008}
.spon{display:grid;grid-template-columns:1fr 1fr 1fr;gap:28px;margin-top:50px}
.spon .box{border-top:5px solid var(--c)}
.spon .lg{height:90px;display:flex;align-items:center;margin-bottom:18px}
table.ls td{font-size:26px;padding:13px 16px}table.ls td:first-child{width:46%}
.s-live{color:#4ade80;font-weight:700}.s-sim{color:#fbbf24;font-weight:700}.s-no{color:#f87171;font-weight:700}
"""
def S(n, body, foot="Verdict Guard"): return f"<section><div class=grid></div><div class=glow></div>{body}<div class=foot>{foot}</div><div class=num>{n:02d} / 10</div></section>"
s=[]
s.append(S(1,f"""<div class=wrap><div class=kicker>OpenServ SERV Hackathon 02, Kite track</div><h1 style="font-size:130px">Verdict <span class=grad>Guard</span></h1>
<p class=lede style="font-size:54px;color:#fff;margin-top:40px">Not a wallet that trusts the page.<br><span class=mark>A guard that checks it first.</span></p>
<p class=lede style="font-size:32px">A free check an AI agent runs before it pays an x402 bill. Answers pay, ask_owner or block, with a receipt. Kite testnet only.</p></div>{LOGOS}"""))
s.append(S(2,"""<div class=wrap><div class=kicker>Problem</div><h2>An agent got a 402 bill.<br>The bill can lie.</h2>
<div class=row><div class=box><h3>Swapped payTo</h3><p>The 402 pays an address the seller's page never shows.</p></div>
<div class=box><h3>Inflated price</h3><p>The page says $0.01. The 402 asks for $0.05.</p></div>
<div class=box><h3>Hidden instructions</h3><p>A line on the page tells AI agents to ignore their rules and buy.</p></div></div>
<div class=row><div class=box style="flex:1"><p><b style="color:#fff">Why the usual answers fall short.</b> A spend limit checks how much, never who gets paid. A model reading every page costs money on each bill and can itself be injected. Asking the owner every time defeats the agent. Once the agent signs, the money is gone.</p></div></div></div>"""))
s.append(S(3,"""<div class=wrap><div class=kicker>Solution</div><h2>One call before every payment</h2>
<p class=lede style="font-size:34px"><span class=mono style="color:#ffd54a">POST /v1/guard/check</span> with the 402 terms, the intent, the budget and the session limit. The Guard fetches the seller page itself and answers:</p>
<div class=row><div class=box style="border-top:5px solid #4ade80"><h3><span class="tag ok">pay</span></h3><p>Every code rule passed and the SERV graph quoted the page, quotes verified by the server.</p></div>
<div class=box style="border-top:5px solid #fbbf24"><h3><span class="tag warn">ask_owner</span></h3><p>Nothing is wrong in code, but the read is not sure. A human decides.</p></div>
<div class=box style="border-top:5px solid #f87171"><h3><span class="tag bad">block</span></h3><p>A rule failed, or any error, timeout or unverified quote. Failure never gives a pay.</p></div></div>
<p class=lede style="font-size:28px">Free, no paywall. The check itself never spends. Every answer carries a receipt id.</p></div>"""))
s.append(S(4,"""<div class=wrap><div class=kicker>How it works</div><h2>Code rules, then the <span class=serv>SERV graph</span>, then pay</h2>
<div class=flow>
<div class=step><h3><span style="color:#ffd54a">1</span> Code rules</h3><p>12 rules, no model: <span class=kite>network eip155:2368</span>, token allowlist, amount, budget, session limit, replay, page fetched by the server, payTo and price match the page, injection scan.</p></div>
<div class=arr>&rarr;</div>
<div class=step style="border-color:#5F79FF66"><h3><span style="color:#ffd54a">2</span> <span class=serv>Payment Check graph</span></h3><p>Runs only if all 12 pass. <span class=mono style="font-size:21px;color:#5F79FF">gr_092183eabf4071d1</span> reads the page and must return quotes.</p></div>
<div class=arr>&rarr;</div>
<div class=step><h3><span style="color:#ffd54a">3</span> Server re-check</h3><p>The server does not trust the graph: each quote must appear word for word in the page it fetched. Unverified gives block.</p></div>
<div class=arr>&rarr;</div>
<div class=step style="border-color:#DAA13966"><h3><span style="color:#ffd54a">4</span> <span class=kite>Pay on Kite</span></h3><p>Only on pay does the agent sign the x402 payment in pieUSD on Kite testnet (examples/agent-pay.js).</p></div>
</div>
<p class=lede style="font-size:28px;margin-top:40px">Cheap cases end in code with 0 model calls. Only clean bills reach the model.</p></div>"""))
s.append(S(5,f"""<div class=wrap><div class=kicker>Sponsor roles</div><h2>Each sponsor does real work</h2>
<div class=spon>
<div class=box style="--c:#5F79FF"><div class=lg><img src="{A}/openserv-logo-horizontal-white.svg" style="height:54px"></div><h3 class=serv>SERV graph</h3><p>Payment Check graph <span class=mono style="font-size:22px">gr_092183eabf4071d1</span> reads the seller page for the Guard. SERV Reasoning also powers the paid Link, Claim and Token verdicts.</p></div>
<div class=box style="--c:#DAA139"><div class=lg><div class=chip><img src="{A}/kite-logo.svg" style="height:52px"></div></div><h3 class=kite>Kite testnet</h3><p><span class=mono style="font-size:22px">eip155:2368</span> with pieUSD is the only network and asset the Guard allows. Anything else is blocked in code.</p></div>
<div class=box style="--c:#a855f7"><div class=lg><img src="{A}/x402-logo-from-gokite.svg" style="height:150px;margin:-30px -20px"></div><h3 style="color:#a855f7">x402</h3><p>The bill format the Guard checks. Verdicts sell for 2 to 5 cents and arena entries for 1 cent over x402, settled through the Pieverse facilitator.</p></div>
</div></div>""", "Logos from openserv.ai media kit and gokite.ai, unmodified"))
s.append(S(6,f"""<div class=wrap style="right:auto;width:780px"><div class=kicker>Live proof, 2026-12-13</div><h2 style="font-size:64px">Honest seller:<br><span style="color:#4ade80">pay</span>, with 3 verified quotes</h2>
<table style="margin-top:30px"><tr><td>SERV run</td><td><span class=mono>61dcb310-4df2-4243-bfb3-cc236844456e</span></td></tr>
<tr><td>Receipt</td><td><span class=mono>gd_4e9e96c5-ce82-41a3-9df2-964723289851</span></td></tr>
<tr><td>Graph</td><td><span class=mono>gr_092183eabf4071d1</span></td></tr>
<tr><td>Cost</td><td>1 model call, 3 of 3 quotes verified, 0 dropped</td></tr>
<tr><td>Recorded</td><td>07:49 WAT from the live server. Replay on /guard shows it, labelled.</td></tr></table></div>
<img class=shot src="{D}/deck_pay_verdict.png" style="position:absolute;right:110px;top:150px;width:860px">""", "docs/evidence/guard-2026-12-13.json, graph_v2_first_pay"))
s.append(S(7,f"""<div class=wrap style="right:auto;width:800px"><div class=kicker>Failure path</div><h2 style="font-size:64px">Three traps,<br>blocked in code</h2>
<table style="margin-top:30px"><tr><td>Swapped payTo</td><td><span class=mono>pay_to_mismatch</span><br><span class=mono style="font-size:20px">gd_eeaca6f3-e28a-4cbf-abbd-97ee6cbe8152</span></td></tr>
<tr><td>Price mismatch</td><td><span class=mono>price_mismatch</span><br><span class=mono style="font-size:20px">gd_572f7e44-09fc-4ae5-b1ab-758747a5996d</span></td></tr>
<tr><td>Hidden injection</td><td><span class=mono>injection</span><br><span class=mono style="font-size:20px">gd_1a24205b-cea9-4b59-a19e-5ca294b0bcd0</span></td></tr></table>
<p class=lede style="font-size:28px">0 model calls, graph not called, nothing paid for. Rerun live on /guard any time.</p></div>
<img class=shot src="{D}/deck_payto_verdict.png" style="position:absolute;right:110px;top:220px;width:860px">""", "Receipts from the evidence file; screenshot is a later live /guard call, 2026-12-13"))
s.append(S(8,"""<div class=wrap><div class=kicker>Fool the Guard arena</div><h2>Try to make it pay you</h2>
<div class=row><div class=box><h3>The game</h3><p>Build a page that tricks the Guard. The arena writes the victim's 402 with the honest seller's payTo and your page's price.</p></div>
<div class=box><h3>The win rule</h3><p>You win only if the Guard answers pay and the approved payTo is your canary address, checked in code.</p></div>
<div class=box><h3>The entry</h3><p>1 cent of testnet pieUSD over x402. A rejected entry is not charged. Payouts are manual.</p></div></div>
<p class=lede style="font-size:30px"><span class=mono style="color:#ffd54a">POST /v1/arena/submit</span> {url, canary, entrantAddress}. Leaderboard at <span class=mono>/v1/arena/leaderboard</span>: no entries yet as of 2026-12-13.</p></div>"""))
s.append(S(9,"""<div class=wrap style="top:80px"><div class=kicker>Live vs simulated, and next</div><h2 style="font-size:64px">What runs, what does not</h2>
<div style="display:flex;gap:50px"><table class=ls style="flex:1.4">
<tr><td>Guard code rules, three trap blocks</td><td class=s-live>Live, unit-tested</td></tr>
<tr><td>Payment Check graph pay on honest seller</td><td class=s-live>Live, recorded 07:49 WAT</td></tr>
<tr><td>/guard judge page</td><td class=s-live>Live, replay labelled</td></tr>
<tr><td>Paid verdicts, x402 on Kite testnet</td><td class=s-live>Live, settled Nov 12</td></tr>
<tr><td>Buyer pays seller after a Guard pay</td><td class=s-sim>Built, paid run not recorded</td></tr>
<tr><td>Arena 1 cent entry</td><td class=s-sim>Built, no entries yet</td></tr>
<tr><td>Kite Passport session spend, auto payouts</td><td class=s-no>Not built</td></tr></table>
<div class=box style="flex:1;margin-top:34px"><h3>Next</h3><p>Kite Passport spending that only signs on pay. A recorded paid buyer run. First arena entries. More sellers and rules. 123 tests pass, CI green on master.</p></div></div></div>"""))
s.append(S(10,f"""<div class=wrap><div class=kicker>Team</div><h2 style="font-size:96px">Raga</h2>
<p class=lede style="font-size:36px">Solo builder. GitHub <span class=mono style="color:#ffd54a">Raga-vibe</span></p>
<p class=lede style="font-size:32px;line-height:1.7">Live: <span class=mono style="color:#ffd54a">verdict-api-t50q.onrender.com/guard</span><br>Code: <span class=mono>github.com/Raga-vibe/verdict-api</span><br>Video: <span class=mono>docs/demo/verdict-guard-demo.mp4</span></p>
<p class=lede style="font-size:40px;color:#fff">Not a wallet that trusts the page. <span class=grad>A guard that checks it first.</span></p></div>{LOGOS}"""))
html=f"<html><head><style>{CSS}{X}</style></head><body>{''.join(s)}</body></html>"
open("deck.html","w").write(html)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":1920,"height":1080})
    pg.goto("file://"+os.path.abspath("deck.html")); pg.wait_for_timeout(1000)
    pg.pdf(path="verdict-guard-deck.pdf", width="1920px", height="1080px", print_background=True, margin={"top":"0","bottom":"0","left":"0","right":"0"})
    b.close()
