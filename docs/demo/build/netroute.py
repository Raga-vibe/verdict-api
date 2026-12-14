# Route every browser request through Python urllib (sandbox browser has no direct internet).
import urllib.request, urllib.error
def handler(route):
    r=route.request
    if r.url.startswith("http://127.0.0.1"): return route.continue_()
    try:
        h={k:v for k,v in r.headers.items() if k.lower() not in ("host","content-length","accept-encoding")}
        req=urllib.request.Request(r.url,data=r.post_data_buffer,headers=h,method=r.method)
        try: resp=urllib.request.urlopen(req,timeout=25); st=resp.status; body=resp.read(); hd=dict(resp.headers)
        except urllib.error.HTTPError as e: st=e.code; body=e.read(); hd=dict(e.headers)
        hd={k:v for k,v in hd.items() if k.lower() not in ("content-encoding","transfer-encoding","content-length","content-security-policy")}
        hd["access-control-allow-origin"]="*"
        route.fulfill(status=st,body=body,headers=hd)
    except Exception as e:
        route.abort()
def setup(ctx): ctx.route("**/*", handler)
