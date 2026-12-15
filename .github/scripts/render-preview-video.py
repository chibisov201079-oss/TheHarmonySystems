"""Create a silent, seamless 15-second THS preview film from procedural artwork.
The existing repository logo is composited unchanged; no generated monogram.
Output is built during Pages deployment, not committed as a binary.
"""
from pathlib import Path
import math, random, subprocess
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "preview"
W, H, FPS, SECONDS = 960, 420, 24, 15
CX, CY = 480, 201
rng = random.Random(42)
base = Image.new("RGB", (W,H))
pixels = base.load()
for y in range(H):
    for x in range(W):
        g = math.exp(-(((x-CX)/310)**2 + ((y-CY)/180)**2))
        b = math.exp(-(((x-730)/450)**2+((y-100)/190)**2))
        pixels[x,y] = (int(8+22*g+5*b),int(11+29*g+13*b),int(18+23*g+19*b))
d = ImageDraw.Draw(base)
stars = [(rng.randrange(W),rng.randrange(H),rng.choice([1,1,1,2]),rng.randrange(45,150)) for _ in range(160)]
for x,y,r,v in stars:
    d.ellipse((x-r,y-r,x+r,y+r),fill=(v,int(v*.93),int(v*.82)))
for rx,ry in [(365,132),(289,98),(193,62)]:
    d.ellipse((CX-rx,CY-ry,CX+rx,CY+ry),outline=(73,68,53),width=1)

def sphere(radius, color, ring=False):
    size=radius*2+14
    im=Image.new("RGBA",(size,size)); pix=im.load()
    center=size/2
    for y in range(size):
        for x in range(size):
            a,b=(x-center)/radius,(y-center)/radius
            q=a*a+b*b
            if q>=1: continue
            z=math.sqrt(1-q)
            lam=max(0,-.55*a-.65*b+.52*z)
            spec=max(0, -.47*a-.55*b+.69*z)**24
            rim=(1-z)**2
            tint=[min(255,int(v*(.19+.81*lam)+105*spec+27*rim)) for v in color]
            pix[x,y]=(*tint,min(255,int((1-math.sqrt(q))*radius*180)))
    if ring:
        layer=Image.new("RGBA", (size+34,size+34)); layer.alpha_composite(im,(17,17))
        draw=ImageDraw.Draw(layer); c=layer.width/2
        draw.ellipse((c-radius-13,c-radius*.25,c+radius+13,c+radius*.25),outline=(214,185,132,170),width=2)
        return layer.rotate(17,resample=Image.Resampling.BICUBIC,expand=True)
    return im

planets=[(365,132,38,(220,173,99),True,1,.11),(289,98,27,(80,178,145),False,-1,.54),(193,62,16,(145,181,195),False,1,.78)]
sprites=[sphere(p[2],p[3],p[4]) for p in planets]
logo=Image.open(OUT/"logo_hs.png").convert("RGBA")
logo.thumbnail((164,164),Image.Resampling.LANCZOS)
def compose(n):
    t=2*math.pi*n/(FPS*SECONDS)
    im=base.copy().convert("RGBA")
    glow=Image.new("RGBA",(W,H))
    gd=ImageDraw.Draw(glow)
    pulse=int(38+16*math.sin(t))
    gd.ellipse((CX-96,CY-96,CX+96,CY+96),fill=(81,216,150,pulse))
    im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(26)))
    draw=ImageDraw.Draw(im)
    for phase in range(25):
        a=t-phase*.013
        x=CX+365*math.cos(a); y=CY+132*math.sin(a)
        v=int(220*(1-phase/26))
        draw.ellipse((x-1.7,y-1.7,x+1.7,y+1.7),fill=(min(255,v+25),min(255,v+45),min(255,v+20),255))
    locations=[]
    for p,sp in zip(planets,sprites):
        rx,ry,_,_,_,direction,offset=p
        a=direction*t+2*math.pi*offset
        locations.append((math.sin(a),int(CX+rx*math.cos(a)),int(CY+ry*math.sin(a)),sp))
    def put(loc):
        _,x,y,sp=loc
        im.alpha_composite(sp,(x-sp.width//2,y-sp.height//2))
    for loc in sorted(locations,key=lambda z:z[0]):
        if loc[0]<0: put(loc)
    draw=ImageDraw.Draw(im)
    draw.rounded_rectangle((CX-91,CY-91,CX+91,CY+91),radius=24,fill=(17,25,29,250),outline=(193,163,109,255),width=2)
    im.alpha_composite(logo,(CX-logo.width//2,CY-logo.height//2))
    for loc in sorted(locations,key=lambda z:z[0]):
        if loc[0]>=0: put(loc)
    return im.convert("RGB")

OUT.mkdir(exist_ok=True)
poster=compose(0); poster.save(OUT/"universe-poster.jpg",quality=91,optimize=True)
cmd=["ffmpeg","-y","-hide_banner","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-an","-c:v","libx264","-preset","fast","-crf","23","-pix_fmt","yuv420p","-movflags","+faststart",str(OUT/"universe.mp4")]
proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
try:
    for n in range(FPS*SECONDS): proc.stdin.write(compose(n).tobytes())
finally:
    proc.stdin.close()
if proc.wait()!=0: raise SystemExit("ffmpeg failed")
subprocess.run(["ffprobe","-v","error","-show_entries","format=duration,size","-of","json",str(OUT/"universe.mp4")],check=True)
