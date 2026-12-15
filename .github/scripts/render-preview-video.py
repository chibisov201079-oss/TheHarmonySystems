"""Create a silent, seamless 15-second THS preview film from procedural artwork.
The existing repository logo is composited unchanged; no generated monogram.
Output is built during Pages deployment, not committed as a binary.
"""
from pathlib import Path
import math, random, subprocess, shutil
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
# Preserve the existing artwork, using its central circular region instead of a square tile.
source_logo = Image.open(OUT/"logo_hs.png").convert("RGBA")
side = min(source_logo.size)
crop = int(side * 0.82)
left = (source_logo.width-crop)//2
top = (source_logo.height-crop)//2
logo = source_logo.crop((left,top,left+crop,top+crop)).resize((152,152),Image.Resampling.LANCZOS)
mask = Image.new("L",(608,608))
ImageDraw.Draw(mask).ellipse((0,0,607,607),fill=255)
mask = mask.resize(logo.size,Image.Resampling.LANCZOS)
from PIL import ImageChops
logo.putalpha(ImageChops.multiply(logo.getchannel("A"),mask))
core = sphere(91,(93,159,132))
# A circular glass housing, with a gold rim and no rectangular background.
core_size = 196
core = core.resize((core_size,core_size),Image.Resampling.LANCZOS)
core.alpha_composite(logo,((core_size-logo.width)//2,(core_size-logo.height)//2))
rim = Image.new("RGBA",(core_size*3,core_size*3))
rd = ImageDraw.Draw(rim)
rd.ellipse((20,20,core_size*3-21,core_size*3-21),outline=(116,83,39,255),width=9)
rd.ellipse((27,27,core_size*3-28,core_size*3-28),outline=(223,184,108,245),width=6)
rd.arc((33,33,core_size*3-34,core_size*3-34),195,302,fill=(255,241,195,255),width=8)
rd.ellipse((59,59,core_size*3-60,core_size*3-60),outline=(100,211,162,165),width=4)
core.alpha_composite(rim.resize(core.size,Image.Resampling.LANCZOS))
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
    # Pulse the entire round core very gently. Highlights remain within its circular silhouette.
    scale = 1 + 0.018*math.sin(2*t)
    size = round(core_size*scale)
    nucleus = core.resize((size,size),Image.Resampling.LANCZOS)
    reflection = Image.new("RGBA",(size,size))
    rd = ImageDraw.Draw(reflection)
    angle = 215 + 24*math.sin(t)
    rd.arc((8,8,size-9,size-9),angle,angle+42,fill=(255,238,191,150),width=2)
    nucleus.alpha_composite(reflection)
    im.alpha_composite(nucleus,(CX-size//2,CY-size//2))
    for loc in sorted(locations,key=lambda z:z[0]):
        if loc[0]>=0: put(loc)
    return im.convert("RGB")

OUT.mkdir(exist_ok=True)
poster=compose(0); poster.save(OUT/"universe-core6-poster.jpg",quality=91,optimize=True)
cmd=["ffmpeg","-y","-hide_banner","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-an","-c:v","libx264","-preset","fast","-crf","23","-pix_fmt","yuv420p","-movflags","+faststart",str(OUT/"universe-core6.mp4")]
proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
try:
    for n in range(FPS*SECONDS): proc.stdin.write(compose(n).tobytes())
finally:
    proc.stdin.close()
if proc.wait()!=0: raise SystemExit("ffmpeg failed")
subprocess.run(["ffprobe","-v","error","-show_entries","format=duration,size","-of","json",str(OUT/"universe-core6.mp4")],check=True)

# Keep the earlier direct links functional as aliases.
shutil.copyfile(OUT/"universe-core6.mp4",OUT/"universe.mp4")
shutil.copyfile(OUT/"universe-core6-poster.jpg",OUT/"universe-poster.jpg")

# Generate a separately named browser-compatible pair for preview 7.
shutil.copyfile(OUT/"universe-core6.mp4",OUT/"universe-core7.mp4")
subprocess.run(["ffmpeg","-y","-hide_banner","-loglevel","error","-i",str(OUT/"universe-core7.mp4"),"-c:v","libvpx-vp9","-b:v","0","-crf","34","-an",str(OUT/"universe-core7.webm")],check=True)

# Compact H.264 baseline version for mobile hardware decoding.
subprocess.run(["ffmpeg","-y","-hide_banner","-loglevel","error","-i",str(OUT/"universe-core6.mp4"),"-vf","scale=640:280,fps=20","-c:v","libx264","-profile:v","baseline","-level:v","3.0","-preset","fast","-crf","25","-pix_fmt","yuv420p","-an","-movflags","+faststart",str(OUT/"universe-lite9.mp4")],check=True)
subprocess.run(["ffprobe","-v","error","-show_entries","stream=codec_name,profile,width,height:format=duration,size","-of","json",str(OUT/"universe-lite9.mp4")],check=True)
