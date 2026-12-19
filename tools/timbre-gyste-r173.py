import math,wave,struct
SR=44100;DUR=2.85
N=int(SR*DUR);buf=[0.0]*N
def note(t0,f,dur=0.9,amp=0.5):
  s=int(t0*SR);n=int(dur*SR)
  for i in range(n):
    if s+i>=N:break
    t=i/SR
    env=math.exp(-t*5.5)*(min(1,t/0.004))
    v=math.sin(2*math.pi*f*t)+0.35*math.sin(2*math.pi*f*3.93*t)*math.exp(-t*18)+0.18*math.sin(2*math.pi*f*2*t)*math.exp(-t*9)
    buf[s+i]+=amp*env*v
hz=lambda m:440*2**((m-69)/12)
# Melodía original GYSTE (Mi mayor), dos frases.
seq=[(0.00,76),(0.16,80),(0.32,83),(0.48,88),(0.72,83),(0.88,85),(1.04,83),(1.20,80),
     (1.44,76),(1.60,80),(1.76,83),(1.92,85),(2.08,88),(2.24,83),(2.40,88)]
for t,m in seq:note(t,hz(m),amp=0.42)
for t,m in [(0.0,52),(0.72,57),(1.44,52),(2.08,59)]:note(t,hz(m),dur=0.7,amp=0.22)
peak=max(abs(x) for x in buf);buf=[x/peak*0.92 for x in buf]
fade=int(0.05*SR)
for i in range(fade):buf[N-1-i]*=i/fade
w=wave.open('tono.wav','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR)
w.writeframes(b''.join(struct.pack('<h',int(x*32767)) for x in buf));w.close()
