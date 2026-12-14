import subprocess, json
order=["01_title","02_problem","03_why","04_how","05a_seller","05b_guard","05c_kscan","06_fail","06b_evid","07_evidence","08_limits","09_end"]
dur={n:float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f"seg/{n}.mp4"])) for n in order}
st={}; t=0
for n in order: st[n]=t; t+=dur[n]
total=t
# (segment, rel_start, rel_end or None=segment end, text)
C=[("01_title",0,None,"Verdict Guard: a check an AI agent runs before it spends."),
("02_problem",0,None,"An agent with a wallet can be tricked into paying the wrong address or the wrong price."),
("03_why",0,8,"A spend limit checks how much, never who gets paid."),
("03_why",8,None,"A model alone costs money on every bill and can be injected. Asking the owner every time defeats the agent."),
("04_how",0,7,"Verdict Guard runs 13 code rules first. No model involved."),
("04_how",7,None,"Only if all pass do three SERV graphs read the page. Any error or doubt is a block."),
("05a_seller",0,None,"The live demo seller: Harbor Data, Lagos Weather Pack, 0.01 native KITE on Kite testnet."),
("05b_guard",0,4.4,"On /guard the agent sends that 402 bill to the Guard. Replay is off: this is a live call."),
("05b_guard",4.4,10.5,"Code rules first, then the three SERV graphs. This wait is sped up 2x."),
("05b_guard",10.5,17,"Decision: pay, with three quotes from the page. Receipt gd_69727be2."),
("05b_guard",17,25,"13 of 13 code rules pass: chain 2368, native KITE, budget, payTo and price match the page."),
("05b_guard",25,33.5,"Payment Check: pay. Link Check: safe. Token Check: unclear, as native KITE has no token market; code allows it."),
("05b_guard",33.5,None,"The server checks each quote word for word against the page it fetched itself."),
("05c_kscan",0,6,"After a Guard pay, the buyer sent 0.01 KITE to the checked payTo. This is that tx on KiteScan."),
("05c_kscan",6,None,"Block 22050918, status success, 2026-12-13 22:36 WAT. No new tx was sent for this video."),
("06_fail",0,9,"Failure path, live calls. Swapped payTo: block, rule pay_to_mismatch, 0 model calls."),
("06_fail",9,15.6,"Look-alike payTo, same first and last characters: block, rule pay_to_lookalike."),
("06_fail",15.6,22,"Price mismatch: the page says 0.01 KITE, the 402 asks 0.05. Blocked in code."),
("06_fail",22,None,"Hidden injection: a hidden line tells agents to buy. Blocked in code, SERV graphs not run."),
("06b_evid",0,9,"/proof: 235 tests pass, and every run id and receipt is tied to a file in docs/evidence."),
("06b_evid",9,15,"The Guard-approved KiteScan tx is listed here too, with its evidence file."),
("06b_evid",15,None,"/dashboard counts this session live: 4 checks settled in code, 1 reached the graphs, 3 SERV graph runs."),
("07_evidence",0,None,"Every id is public. Check them on /proof, on KiteScan and in the repo."),
("08_limits",0,None,"Limits: testnet only, Kite Passport agent pending KYC, receipts reset on redeploy, free arena entry, phrase-based injection check."),
("09_end",0,None,"Not a wallet that trusts the page. A guard that checks it first.")]
def ts(x,sep=","):
    h=int(x//3600); m=int(x%3600//60); s=x%60
    return f"{h:02d}:{m:02d}:{int(s):02d}{sep}{int(round((s-int(s))*1000)):03d}" if sep=="," else f"{h}:{m:02d}:{s:05.2f}"
rows=[]
for seg,a,b,txt in C:
    s0=st[seg]+a; s1=st[seg]+(b if b is not None else dur[seg])-0.05
    assert "\u2014" not in txt; rows.append((round(s0,2),round(s1,2),txt))
open("captions.srt","w").write("".join(f"{i+1}\n{ts(a)} --> {ts(b)}\n{t}\n\n" for i,(a,b,t) in enumerate(rows)))
ass="""[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Red Hat Text,40,&H00FFFFFF,&H00FFFFFF,&H10100A0B,&H10100A0B,-1,0,0,0,100,100,0,0,3,14,0,2,220,220,46,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""+"".join(f"Dialogue: 0,{ts(a,'.')},{ts(b,'.')},Cap,,0,0,0,,{t}\n" for a,b,t in rows)
open("captions.ass","w").write(ass)
json.dump({"starts":st,"durations":dur,"total":total},open("timeline.json","w"),indent=1)
print(total); print(json.dumps(st))
