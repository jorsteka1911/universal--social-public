# Timbre telefónico de GYSTE r175: "riiing-riiing" de teléfono electrónico (trino de dos frecuencias).
# Sonido genérico de teléfono sintetizado por código; no es una grabación ni copia el tono de ninguna app.
import math,wave,struct
SR=44100;DUR=2.9;N=int(SR*DUR);buf=[0.0]*N
F1,F2,WARBLE=1050.0,1320.0,20.0          # alterna entre dos frecuencias 20 veces por segundo
RINGS=[(0.0,0.95),(1.2,0.95)]            # dos timbrazos de 0,95 s separados por 0,25 s
ph=0.0
for i in range(N):
  t=i/SR;a=0.0
  for s,d in RINGS:
    if s<=t<s+d:a=min(1,(t-s)/0.005)*min(1,(s+d-t)/0.012)
  sel=0.5+0.5*math.tanh(12*math.sin(2*math.pi*WARBLE*t))   # cambio rápido pero sin chasquido
  f=F1+(F2-F1)*sel;ph+=2*math.pi*f/SR
  v=math.sin(ph)+0.33*math.sin(3*ph)+0.18*math.sin(5*ph)    # onda casi cuadrada: suena fuerte en altavoces de móvil
  buf[i]=a*v
peak=max(abs(x) for x in buf)
buf=[0.98*math.tanh(1.8*x/peak)/math.tanh(1.8) for x in buf]
on=[x for x in buf if x];rms=math.sqrt(sum(x*x for x in buf)/N)
print("RMS dBFS total",round(20*math.log10(rms),1),"| durante el timbre",round(20*math.log10(math.sqrt(sum(x*x for x in on)/len(on))),1))
w=wave.open('tono175.wav','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR)
w.writeframes(b''.join(struct.pack('<h',int(max(-1,min(1,x))*32767)) for x in buf));w.close()
