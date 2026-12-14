# Deck screenshots: /guard with Replay on (recorded answers, no live calls), plus a KiteScan frame from the live recording.
from playwright.sync_api import sync_playwright
import fonts, subprocess
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={"width":1536,"height":864},device_scale_factor=2); fonts.setup(ctx); pg=ctx.new_page()
    calls=[]; pg.on("request", lambda r: calls.append(r.url) if "/v1/guard/check" in r.url else None)
    pg.goto("http://127.0.0.1:8790/guard", wait_until="networkidle"); pg.click("#replay"); pg.wait_for_timeout(400)
    print("replay", pg.get_attribute("#replay","aria-checked"))
    for k,fn in [("seller","deck_pay_card.png"),("payto","deck_payto_card.png")]:
        pg.click(f".scn[data-id={k}]"); pg.wait_for_selector("#out .ac.decided"); pg.wait_for_timeout(1500)
        pg.locator("#out .ac.decided").screenshot(path=fn)
        print(k, pg.locator("#out .banner").inner_text()[:160])
    print("live calls made:", len(calls))
    b.close()
subprocess.run(["ffmpeg","-v","error","-y","-ss","62","-i","kscan.webm","-frames:v","1","-vf","crop=1300:600:180:30","deck_kscan.png"])
