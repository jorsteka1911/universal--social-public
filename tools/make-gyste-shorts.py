"""Original GYSTE shorts, drawn frame by frame (no third-party footage)."""
import math, subprocess, sys, random
from PIL import Image, ImageDraw, ImageFont
W,H,FPS=360,640,24
BG=(8,23,34);PANEL=(16,40,58);MINT=(93,225,195);A=(77,227,190);B=(37,170,207);TXT=(243,248,249);MUTED=(173,191,202)
F="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";FB="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
def font(s,b=False):return ImageFont.truetype(FB if b else F,s)
def center(d,y,text,f,fill=TXT):
    w=d.textlength(text,font=f);d.text(((W-w)/2,y),text,font=f,fill=fill)
def wrap(d,text,f,maxw):
    out=[];line=""
    for w in text.split():
        t=(line+" "+w).strip()
        if d.textlength(t,font=f)<=maxw:line=t
        else:out.append(line);line=w
    if line:out.append(line)
    return out
def brand(d):
    d.rounded_rectangle((16,16,48,48),9,fill=A);center_x=32
    g=font(20,True);d.text((center_x-d.textlength("G",font=g)/2,18),"G",font=g,fill=(6,35,51))
    d.text((56,22),"GYSTE",font=font(16,True),fill=TXT)
def encode(frames,out):
    p=subprocess.Popen(["ffmpeg","-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-c:v","libx264","-pix_fmt","yuv420p","-preset","slow","-crf","30","-movflags","+faststart",out],stdin=subprocess.PIPE)
    for im in frames:p.stdin.write(im.tobytes())
    p.stdin.close();assert p.wait()==0
def breathing(out):
    total=20*FPS;frames=[]
    for i in range(total):
        t=i/FPS;c=t%10
        k=(c/4) if c<4 else 1-(c-4)/6
        k=0.5-0.5*math.cos(math.pi*k)
        im=Image.new("RGB",(W,H),BG);d=ImageDraw.Draw(im);brand(d)
        center(d,84,"Espiritualidad",font(15,True),MINT)
        center(d,108,"Respira conmigo · 4 y 6",font(20,True))
        r=60+80*k;cx,cy=W/2,H/2+10
        for j in range(12,0,-1):
            rr=r+j*4;a=j/12
            col=tuple(int(BG[n]*(a)+((A[n]+B[n])//2)*(1-a)*0.35+BG[n]*0) for n in range(3))
            d.ellipse((cx-rr,cy-rr,cx+rr,cy+rr),fill=tuple(min(255,int(BG[n]+(MINT[n]-BG[n])*0.10*(1-a))) for n in range(3)))
        d.ellipse((cx-r,cy-r,cx+r,cy+r),fill=tuple(int(A[n]+(B[n]-A[n])*k) for n in range(3)))
        word="Inhala" if c<4 else "Exhala"
        secs=math.ceil(4-c) if c<4 else math.ceil(6-(c-4))
        secs=max(1,secs)
        center(d,cy-22,word,font(26,True),(6,35,51))
        center(d,cy+10,str(min(secs,6)),font(22,True),(6,35,51))
        center(d,H-120,"Inhala 4 segundos por la nariz.",font(14),MUTED)
        center(d,H-98,"Exhala 6 segundos, despacio.",font(14),MUTED)
        center(d,H-60,"Si te mareas, vuelve a tu ritmo normal.",font(12),MUTED)
        frames.append(im)
    encode(frames,out)
def sky(out):
    rnd=random.Random(7);stars=[(rnd.random()*W,rnd.random()*H*0.62,rnd.random()) for _ in range(140)]
    steps=[("Anota la hora exacta","y el lugar donde estás."),("Mide cuánto dura","y hacia dónde se mueve."),("Graba con el móvil apoyado","y sin zoom digital."),("Compara antes de concluir:","aviones, satélites, globos."),("Comparte en GYSTE","con hora y lugar: datos, no rumores.")]
    per=4*FPS;frames=[]
    for i in range(per*len(steps)):
        s=i//per;f=(i%per)/per;t=i/FPS
        im=Image.new("RGB",(W,H),BG);d=ImageDraw.Draw(im)
        for x,y,b in stars:
            v=int(120+120*b*(0.6+0.4*math.sin(t*2+b*9)));d.point((x,y),fill=(v,v,min(255,v+20)))
        sx=(t*22)%(W+80)-40;sy=150+20*math.sin(t*0.7)
        d.ellipse((sx-3,sy-3,sx+3,sy+3),fill=MINT)
        for k in range(1,8):d.point((sx-k*5,sy),fill=tuple(int(MINT[n]*(1-k/8)+BG[n]*(k/8)) for n in range(3)))
        brand(d)
        center(d,84,"OVNI y cielo",font(15,True),MINT)
        center(d,108,"¿Viste algo raro en el cielo?",font(20,True))
        y0=H*0.56
        d.rounded_rectangle((20,y0,W-20,y0+170),18,fill=PANEL,outline=(37,67,89))
        center(d,y0+14,f"Paso {s+1} de {len(steps)}",font(13,True),MINT)
        a=min(1,f*4)
        col=tuple(int(PANEL[n]+(TXT[n]-PANEL[n])*a) for n in range(3))
        yy=y0+48
        for part in steps[s]:
            for line in wrap(d,part,font(19,True),W-70):center(d,yy,line,font(19,True),col);yy+=28
        center(d,H-44,"El punto que cruza es una animación, no una grabación.",font(11),MUTED)
        frames.append(im)
    encode(frames,out)
breathing(sys.argv[1]+"/respiracion-4-6.mp4");sky(sys.argv[1]+"/cielo-registrar.mp4")
