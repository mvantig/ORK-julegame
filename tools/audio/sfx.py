import numpy as np, soundfile as sf, subprocess, sys
sys.path.insert(0,'/tmp/work')
from compose import Song
SR=48000
def env(n, a=0.003, r=0.08, hold=None):
    t=np.arange(n)/SR; e=np.ones(n)
    na=int(a*SR); e[:na]=np.linspace(0,1,na)
    nr=int(r*SR); e[-nr:]*=np.linspace(1,0,nr)**2
    return e
def beep(f, dur=0.2, vol=0.6):
    n=int(dur*SR); t=np.arange(n)/SR
    w=np.sin(2*np.pi*f*t)+0.35*np.sin(2*np.pi*2*f*t)+0.18*np.sin(2*np.pi*3*f*t)+0.08*np.sin(2*np.pi*4*f*t)
    click=np.exp(-t*900)*np.sin(2*np.pi*3500*t)*0.5
    thump=np.sin(2*np.pi*(120*np.exp(-t*25)+50)*t)*np.exp(-t*30)*0.9
    return vol*(w*env(n,0.002,0.06)+click+thump)/1.6
def place(buf, x, at):
    i=int(at*SR); 
    if i+len(x)>len(buf): x=x[:len(buf)-i]
    buf[i:i+len(x)]+=x
def stereo(m): return np.stack([m,m],1)
def load(path):
    x,sr=sf.read(path); 
    assert sr==SR, sr
    return x if x.ndim==2 else stereo(x)
def fs(name, build, secs):
    s=build(); s.save(f'/tmp/work/sfx/{name}.mid')
    subprocess.run(['fluidsynth','-ni','-q','-g','0.7','-r',str(SR),'-F',f'/tmp/work/sfx/{name}.wav','/usr/share/sounds/sf3/MuseScore_General_Full.sf3',f'/tmp/work/sfx/{name}.mid'],check=True,stderr=subprocess.DEVNULL)
    x=load(f'/tmp/work/sfx/{name}.wav'); return x[:int(secs*SR)]

# --- GO hit: brass + orchestra hit + crash + kick
def go_song():
    s=Song(120); s.inst(0,61,vol=127,rev=40); s.inst(1,55,vol=110,rev=40); s.inst(2,56,vol=120,rev=40)
    s.prog[9]=(16,128,127,64,30); s.tracks[9]=[]
    for nt in (62,66,69,74): s.n(0,0,nt,1.3,127)
    for nt in (62,74): s.n(1,0,nt,0.5,127)
    s.n(2,0,86,1.2,127); s.n(2,0,81,1.2,110)
    s.n(9,0,49,3,127); s.n(9,0,57,3,110); s.n(9,0,36,0.5,127); s.n(9,0,38,0.5,120)
    return s
go=fs('go-hit',go_song,2.5)

# countdown 3-2-1-GO
L=5.0; cd=np.zeros((int(L*SR),2))
for i in range(3): place(cd, stereo(beep(880,0.22,0.7)), 0.2+i)
place(cd, stereo(beep(1760,0.5,0.6)), 3.2)
place(cd, go*1.0, 3.2)
sf.write('/tmp/work/sfx/countdown-go.wav', cd, SR)

# on-target chime: celesta + glock arpeggio up
def chime_song():
    s=Song(160); s.inst(0,8,vol=127,rev=70); s.inst(1,9,vol=110,rev=70); s.inst(2,112,vol=90,rev=80)
    for i,nt in enumerate((74,78,81,86)): s.n(0,i*0.18,nt,1.2,120); s.n(1,i*0.18,nt+12,1.0,95)
    s.n(2,0.6,98,1.5,90)
    return s
ch=fs('chime-raw',chime_song,2.2)
# second: "everyone on target" bigger sparkle
def sync_song():
    s=Song(160); s.inst(0,8,vol=127,rev=70); s.inst(1,9,vol=115,rev=70); s.inst(2,14,vol=100,rev=80); s.inst(3,48,vol=95,rev=70)
    for i,nt in enumerate((74,78,81,86,90,93,98)): s.n(0,i*0.12,nt,1.2,118); s.n(1,i*0.12,nt,1.0,95)
    s.n(2,0.9,86,2,100); s.n(2,0.9,74,2,90)
    for nt in (74,78,81,86): s.n(3,0.9,nt,2.0,90)
    s.prog[9]=(0,128,110,64,60); s.tracks[9]=[]
    for e in range(10): s.n(9,0.9+e*0.25,83,0.25,110 if e%2==0 else 80)
    return s
sy=fs('sync-raw',sync_song,3.5)
out=np.zeros((int(4.0*SR),2)); place(out,ch,0); place(out,sy,1.4)  # (chime, then 'all on target')
sf.write('/tmp/work/sfx/on-target-chime.wav', out, SR)

# referee pea whistle x2 (short, long)
def whistle(dur):
    n=int(dur*SR); t=np.arange(n)/SR
    rng=np.random.default_rng(3)
    # pea rattle: irregular ~35-45 Hz modulation
    rate=40+3*np.sin(2*np.pi*1.3*t)
    ph=np.cumsum(rate)/SR
    rattle=0.5+0.5*np.sign(np.sin(2*np.pi*ph))*np.abs(np.sin(2*np.pi*ph))**0.3
    f=3050+90*np.sin(2*np.pi*ph)+40*np.sin(2*np.pi*5*t)
    phase=2*np.pi*np.cumsum(f)/SR
    tone=np.sin(phase)+0.25*np.sin(2*phase)+0.06*np.sin(3*phase)
    am=0.55+0.45*rattle
    noise=rng.standard_normal(n)
    # bandpassed breath noise via FFT
    N=np.fft.rfft(noise); fr=np.fft.rfftfreq(n,1/SR)
    N*=np.exp(-((fr-3100)/900)**2)+0.15*np.exp(-((fr-6200)/1500)**2)
    breath=np.fft.irfft(N,n); breath/=np.abs(breath).max()
    e=env(n,0.015,0.05)
    sig=(tone*am*0.8+breath*0.25*am)*e
    return sig/np.abs(sig).max()*0.8
wo=np.zeros(int(1.6*SR)); place(wo,whistle(0.22),0.05); place(wo,whistle(0.8),0.38)
wo=stereo(wo)
# add short room
sf.write('/tmp/work/sfx/whistle-dry.wav', wo, SR)
subprocess.run(['ffmpeg','-v','error','-y','-i','/tmp/work/sfx/whistle-dry.wav','-af','aecho=0.8:0.4:35|61:0.25|0.15','/tmp/work/sfx/times-up-whistle.wav'],check=True)
print('ok')
