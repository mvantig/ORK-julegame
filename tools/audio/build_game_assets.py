import sys, subprocess, json, numpy as np, soundfile as sf
sys.path.insert(0,'/tmp/work')
import compose
from compose import Song, race, lobby_xmas, lobby_neutral
SR=48000; SF=compose.SF; OUT='/tmp/work/game'
def run(*a): subprocess.run(a,check=True,stderr=subprocess.DEVNULL)

def render_raw(s, name):
    mid=f'{OUT}/{name}.mid'; wav=f'{OUT}/{name}.raw.wav'
    s.save(mid); run('fluidsynth','-ni','-q','-g','0.6','-r',str(SR),'-R','1','-C','1','-F',wav,SF,mid)
    x,sr=sf.read(wav); assert sr==SR
    return x if x.ndim==2 else np.stack([x,x],1)

def lufs(path):
    r=subprocess.run(['ffmpeg','-i',path,'-af','ebur128=peak=true','-f','null','-'],capture_output=True,text=True).stderr
    i=r.rfind('I:'); return float(r[i+2:].split('LUFS')[0])

def loop(s, name, bars, target=-16.0):
    beats=bars*4
    for ch in s.tracks: s.tracks[ch]=[n for n in s.tracks[ch] if n[0] < beats]
    s.inst(15,0,vol=1); s.n(15,beats+8,20,0.5,1)       # keep rendering for the reverb tail
    x=render_raw(s,name)
    L=int(round(beats*60/s.bpm*SR))
    out=x[:L].copy(); tail=x[L:]
    while len(tail): k=min(L,len(tail)); out[:k]+=tail[:k]; tail=tail[k:]
    sf.write(f'{OUT}/t.wav',np.tile(out,(3,1)),SR)
    run('ffmpeg','-y','-i',f'{OUT}/t.wav','-af','highpass=f=35,acompressor=threshold=-18dB:ratio=3:attack=10:release=150:makeup=2',f'{OUT}/t2.wav')
    y,_=sf.read(f'{OUT}/t2.wav'); y=y[L:2*L]
    sf.write(f'{OUT}/t3.wav',y,SR)
    g=10**((target-lufs(f'{OUT}/t3.wav'))/20); y=y*g
    pk=np.abs(y).max()
    if pk>0.89: y=np.tanh(y/0.89*1.0)*0.89 if pk<1.2 else y*(0.89/pk)
    sf.write(f'{OUT}/{name}.wav',y.astype(np.float32),SR)
    run('ffmpeg','-y','-i',f'{OUT}/{name}.wav','-c:a','libvorbis','-q:a','3',f'{OUT}/{name}.ogg')
    print(name, round(len(y)/SR,2),'s peak',round(pk*1,2))

def oneshot(x, name, target=-14.0, trim=True):
    if trim:
        a=np.abs(x).max(1); i=np.argmax(a>0.003); x=x[i:]
        j=len(a)-np.argmax(a[::-1]>0.0008); x=x[:max(1,j-i)]
    n=int(0.01*SR); x=x.copy(); x[-n:]*=np.linspace(1,0,n)[:,None]
    sf.write(f'{OUT}/t.wav',x,SR)
    g=10**((target-lufs(f'{OUT}/t.wav'))/20) if len(x)>0.4*SR else 1.0
    y=x*g; pk=np.abs(y).max()
    if pk>0.95: y*=0.95/pk
    sf.write(f'{OUT}/{name}.wav',y.astype(np.float32),SR)
    run('ffmpeg','-y','-i',f'{OUT}/{name}.wav','-c:a','libvorbis','-q:a','5',f'{OUT}/{name}.ogg')
    print(name, round(len(y)/SR,2),'s')

if 'music' in sys.argv:
    for xmas in (False,True):
        for r in range(16,40,2):
            loop(race('x',r,xmas=xmas,bars=8,norender=True), f"race{'-xmas' if xmas else ''}-{r}", 8)
    loop(lobby_xmas('x',norender=True),'lobby-xmas',16,target=-17)
    loop(lobby_neutral('x',norender=True),'lobby',16,target=-17)

if 'sfx' in sys.argv:
    import importlib.util
    spec=importlib.util.spec_from_file_location('sfxmod','/tmp/work/sfx.py')
    # reuse rendered wavs from the sample stage
    def L(p):
        x,sr=sf.read(p); assert sr==SR; return x if x.ndim==2 else np.stack([x,x],1)
    exec(open('/tmp/work/sfx.py').read().split('# --- GO hit')[0])   # helpers: beep, stereo, env
    b=stereo(beep(880,0.22,0.7)); pad=np.zeros((int(0.15*SR),2)); oneshot(np.vstack([b,pad]),'beep',trim=False)
    go=L('/tmp/work/sfx/go-hit.wav'); g=np.zeros_like(go); hi=stereo(beep(1760,0.5,0.6)); g[:len(hi)]+=hi; g+=go
    oneshot(g,'go')
    oneshot(L('/tmp/work/sfx/chime-raw.wav'),'chime',target=-16)
    oneshot(L('/tmp/work/sfx/sync-raw.wav'),'sync',target=-15)
    oneshot(L('/tmp/work/sfx/times-up-whistle.wav'),'whistle',target=-14)
    for xmas in (False,True):
        s=Song(120)
        compose_src=compose.podium
        # build the podium song without rendering: capture it
        captured={}
        orig=Song.render
        Song.render=lambda self,*a,**k: captured.setdefault('s',self)
        compose.podium('x',xmas=xmas); Song.render=orig
        s=captured['s']
        for ch in s.tracks: s.tracks[ch]=[(b-6,n,d,v) for (b,n,d,v) in s.tracks[ch] if b>=6]
        x=render_raw(s,'fan'); oneshot(x[:int(5.5*SR)],'fanfare-xmas' if xmas else 'fanfare',target=-13)
    # drum roll: snare + timpani crescendo, 2.4 s, no final hit (the fanfare brings it)
    s=Song(120); s.prog[9]=(48,128,120,64,50); s.tracks[9]=[]; s.inst(2,47,vol=120,rev=50)
    n=int(2.4/0.0625)
    for i in range(n):
        s.n(9,i*0.125,38,0.12,45+int(70*i/n))
        if i%2==0: s.n(2,i*0.125,45,0.25,40+int(70*i/n))
    x=render_raw(s,'roll'); oneshot(x[:int(2.6*SR)],'drumroll',target=-15)
