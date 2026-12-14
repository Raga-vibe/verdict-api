import os
A="file://"+os.path.abspath(os.path.join(os.path.dirname(__file__),"assets"))
CSS="""
*{box-sizing:border-box;margin:0}
body{width:1920px;height:1080px;background:#0b0a10;color:#f3f0f9;font-family:'Red Hat Text',sans-serif;position:relative;overflow:hidden}
.grid{position:absolute;inset:0;background-image:linear-gradient(#1a1626 1px,transparent 1px),linear-gradient(90deg,#1a1626 1px,transparent 1px);background-size:64px 64px;opacity:.55}
.glow{position:absolute;width:1100px;height:1100px;border-radius:50%;background:radial-gradient(circle,#7a1ec955,transparent 65%);right:-300px;top:-420px}
.wrap{position:absolute;left:150px;right:150px;top:100px;bottom:200px}
.kicker{font:600 28px 'IBM Plex Mono',monospace;color:#ffd54a;letter-spacing:.06em;text-transform:uppercase}
.bar{width:96px;height:8px;border-radius:4px;background:#ffd54a;margin-top:22px}
h1{font-family:'Red Hat Display';font-weight:800;font-size:112px;line-height:1;letter-spacing:-.02em;margin-top:22px}
h2{font-family:'Red Hat Display';font-weight:800;font-size:72px;line-height:1.05;letter-spacing:-.015em;margin-top:18px}
.lede{font-size:38px;line-height:1.35;color:#d9d2e8;margin-top:34px;max-width:1500px}
.grad{color:#ffd54a}
.row{display:flex;gap:28px;margin-top:44px}
.box{flex:1;background:#15131dcc;border:1px solid #2e2a3d;border-radius:20px;padding:32px 34px}
.box h3{font-size:36px;font-weight:700;margin-bottom:14px}
.box p{font-size:28px;line-height:1.42;color:#c9c1da}
.mono{font-family:'IBM Plex Mono',monospace}
.logos{position:absolute;left:150px;bottom:210px;display:flex;align-items:center;gap:46px}
.chip{background:#FEF8F0;border-radius:14px;padding:14px 22px;display:flex;align-items:center}
.tag{display:inline-block;font:600 24px 'IBM Plex Mono';padding:6px 14px;border-radius:8px;margin-right:10px}
.ok{color:#06210f;background:#4ade80}.bad{color:#2a0606;background:#f87171}.warn{color:#261a00;background:#fbbf24}
.serv{color:#8b9dff}.kite{color:#DAA139}
table{border-collapse:collapse;width:100%;margin-top:30px}
td{font-size:27px;padding:14px 18px;border-bottom:1px solid #2e2a3d;vertical-align:top;color:#d9d2e8;line-height:1.4}
td:first-child{color:#f3f0f9;font-weight:700;width:30%}
td .mono{font-size:23px;color:#ffd54a}
"""
LOGOS=f"""<div class=logos><img src="{A}/openserv-logo-horizontal-white.svg" style="height:56px"><div class=chip><img src="{A}/kite-logo.svg" style="height:52px"></div></div>"""
