import urllib.request, hashlib, os
C="/tmp/fontcache"; os.makedirs(C,exist_ok=True)
def handler(route):
    u=route.request.url; k=os.path.join(C,hashlib.md5(u.encode()).hexdigest())
    if not os.path.exists(k):
        req=urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36"})
        d=urllib.request.urlopen(req,timeout=20); open(k,"wb").write(d.read()); open(k+".ct","w").write(d.headers.get("content-type",""))
    route.fulfill(body=open(k,"rb").read(), headers={"content-type":open(k+".ct").read(),"access-control-allow-origin":"*"})
def setup(ctx):
    ctx.route("**/fonts.googleapis.com/**", handler); ctx.route("**/fonts.gstatic.com/**", handler)
    ctx.route("**/github.com/**", handler); ctx.route("**/*.githubusercontent.com/**", handler); ctx.route("**/img.shields.io/**", handler)
