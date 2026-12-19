import math,wave,struct
SR=44100;DUR=2.9;N=int(SR*DUR);buf=[0.0]*N
hz=lambda m:440*2**((m-69)/12)
def tone(t0,f,dur,amp=1.0):
  s=int(t0*SR);n=int(dur*SR)
  for i in range(n):
    if s+i>=N:break
    t=i/SR
    a=min(1,t/0.006)*min(1,(dur-t)/0.02)      # ataque rápido, sostenido, sin caída
    trem=0.82+0.18*math.sin(2*math.pi*22*t)    # vibrato de amplitud "de timbre"
    w=2*math.pi*f*t
    v=math.sin(w)+0.55*math.sin(2*w)+0.35*math.sin(3*w)+0.2*math.sin(4*w)+0.12*math.sin(5*w)
    buf[s+i]+=amp*a*trem*v
# Motivo original GYSTE: dos ráfagas de 3 notas ascendentes (Do6-Mi6-Sol6) + nota alta.
for base in (0.0,1.35):
  for k,(m,d) in enumerate([(84,0.22),(88,0.22),(91,0.22),(96,0.42)]):
    tone(base+[0,0.24,0.48,0.72][k],hz(m),d)
    tone(base+[0,0.24,0.48,0.72][k],hz(m-12),d,0.45)   # octava grave para cuerpo
peak=max(abs(x) for x in buf)
buf=[math.tanh(2.2*x/peak)/math.tanh(2.2) for x in buf]  # compresión suave: volumen alto sin recorte duro
buf=[x*0.97 for x in buf]
rms=math.sqrt(sum(x*x for x in buf)/N);print("RMS dBFS",round(20*math.log10(rms),1))
w=wave.open('tono174.wav','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR)
w.writeframes(b''.join(struct.pack('<h',int(max(-1,min(1,x))*32767)) for x in buf));w.close()
