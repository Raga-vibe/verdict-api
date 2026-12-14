import subprocess, json, sys
FPS=30; V="scale=1920:1080:flags=lanczos,fps=30,format=yuv420p"
ENC=["-c:v","libx264","-preset","medium","-crf","20","-pix_fmt","yuv420p","-an"]
def ff(args): r=subprocess.run(["ffmpeg","-v","error","-y"]+args); assert r.returncode==0, args
def card(name,d):
    ff(["-loop","1","-t",str(d),"-i",f"cards/{name}.png","-vf",f"{V},fade=t=in:st=0:d=0.3,fade=t=out:st={d-0.3}:d=0.3"]+ENC+[f"seg/{name}.mp4"])
def clip(out,src,parts,tag):
    # parts: list of (start,end,speed)
    fc=[]; ins=[]
    for i,(a,b,s) in enumerate(parts):
        fc.append(f"[0:v]trim={a}:{b},setpts=(PTS-STARTPTS)/{s},{V}[p{i}]")
    fc.append("".join(f"[p{i}]" for i in range(len(parts)))+f"concat=n={len(parts)}:v=1:a=0[c]")
    fc.append("[c][1:v]overlay=0:0,fade=t=in:st=0:d=0.25[o]")
    ff(["-i",src,"-i",f"cards/{tag}.png","-filter_complex",";".join(fc),"-map","[o]"]+ENC+[f"seg/{out}.mp4"])
plan=[("card","01_title",6),("card","02_problem",9),("card","03_why",16),("card","04_how",14),
 ("clip","05a_seller","happy.webm",[(1.0,8.0,1)],"tag_seller"),
 ("clip","05b_guard","happy.webm",[(12.3,16.7,1),(16.7,28.7,2),(28.7,58.5,1)],"tag_happy"),
 ("clip","05c_kscan","kscan.webm",[(58.5,70.5,1)],"tag_kscan"),
 ("clip","06_fail","fail.webm",[(7.5,16.5,1),(23.2,29.8,1),(36.6,43.0,1),(50.0,56.3,1)],"tag_fail"),
 ("clip","06b_evid","evid.webm",[(2.5,17.5,1),(19.2,30.0,1)],"tag_evid"),
 ("card","07_evidence",8),("card","08_limits",10),("card","09_end",3.7)]
only=sys.argv[1:]
for p in plan:
    if only and p[1] not in only: continue
    card(p[1],p[2]) if p[0]=="card" else clip(p[1],p[2],p[3],p[4])
open("list.txt","w").write("".join(f"file 'seg/{p[1]}.mp4'\n" for p in plan))
