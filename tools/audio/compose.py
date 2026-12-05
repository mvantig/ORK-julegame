import mido, subprocess, sys, os
SF='/usr/share/sounds/sf3/MuseScore_General_Full.sf3'
OUT='/tmp/work/music'
TPB=480

class Song:
    def __init__(s, bpm): s.bpm=bpm; s.tracks={}; s.prog={}
    def inst(s, ch, prog, bank=0, vol=100, pan=64, rev=40):
        s.prog[ch]=(prog,bank,vol,pan,rev); s.tracks.setdefault(ch,[])
    def n(s, ch, beat, note, dur, vel=90):
        s.tracks.setdefault(ch,[]).append((beat,note,dur,vel))
    def save(s, path):
        mf=mido.MidiFile(ticks_per_beat=TPB)
        t0=mido.MidiTrack(); mf.tracks.append(t0)
        t0.append(mido.MetaMessage('set_tempo',tempo=mido.bpm2tempo(s.bpm)))
        for ch,notes in s.tracks.items():
            tr=mido.MidiTrack(); mf.tracks.append(tr)
            prog,bank,vol,pan,rev=s.prog.get(ch,(0,0,100,64,40))
            ev=[(0,mido.Message('control_change',channel=ch,control=0,value=0 if bank==128 else bank)),
                (0,mido.Message('program_change',channel=ch,program=prog)),
                (0,mido.Message('control_change',channel=ch,control=7,value=vol)),
                (0,mido.Message('control_change',channel=ch,control=10,value=pan)),
                (0,mido.Message('control_change',channel=ch,control=91,value=rev))]
            for b,nt,d,v in notes:
                on=int(round(b*TPB)); off=int(round((b+d)*TPB))-1
                ev.append((on,mido.Message('note_on',channel=ch,note=nt,velocity=max(1,min(127,v)))))
                ev.append((off,mido.Message('note_off',channel=ch,note=nt,velocity=0)))
            ev.sort(key=lambda e:(e[0], 0 if e[1].type=='note_off' else 1))
            last=0
            for tk,m in ev:
                tr.append(m.copy(time=tk-last)); last=tk
        mf.save(path)
    def render(s, name, seconds=None, lufs=-14):
        mid=f'{OUT}/{name}.mid'; wav=f'{OUT}/{name}.raw.wav'
        s.save(mid)
        subprocess.run(['fluidsynth','-ni','-q','-g','0.6','-r','48000','-R','1','-C','1','-F',wav,SF,mid],check=True,stderr=subprocess.DEVNULL)
        trim=['-t',str(seconds)] if seconds else []
        af=f'highpass=f=35,acompressor=threshold=-18dB:ratio=3:attack=10:release=150:makeup=2,loudnorm=I={lufs}:TP=-1.5:LRA=9'
        subprocess.run(['ffmpeg','-v','error','-y','-i',wav,*trim,'-af',af+',afade=t=out:st=%s:d=1.2'%((seconds or 999)-1.2) if seconds else af,'-ar','48000','-b:a','192k',f'{OUT}/{name}.mp3'],check=True)
        print(name)

# ---------- helpers
D=62
def chord_notes(root, kind):
    iv={'M':[0,4,7],'m':[0,3,7],'7':[0,4,7,10]}[kind]
    return [root+i for i in iv]
# MIDI note numbers for roots (octave 3)
R={'D':50,'E':52,'F#':54,'G':55,'A':57,'B':59,'C#':49}

def drums_race(s, bars, xmas=False, start=0, fill_every=4):
    ch=9
    for b in range(bars):
        t=start+b*4
        s.n(ch,t,36,0.5,124)            # kick on the catch
        s.n(ch,t+2.5,36,0.5,92)
        s.n(ch,t+1,38,0.5,100); s.n(ch,t+3,38,0.5,108)  # snare 2 & 4
        if b%fill_every==0: s.n(ch,t,49,2,105)          # crash
        for e in range(8):
            if xmas: s.n(ch,t+e*0.5,83,0.5,100 if e%2==0 else 75)  # jingle bell
            s.n(ch,t+e*0.5,42,0.25,70 if e%2 else 85)
        if b%fill_every==fill_every-1:
            for i,x in enumerate([3,3.25,3.5,3.75]): s.n(ch,t+x,[45,47,48,50][i],0.25,95+i*6)

def race(name, rate, xmas=False, bars=16, norender=False):
    bpm=rate*4
    s=Song(bpm)
    s.inst(0,48,vol=88,pan=50,rev=50)      # Strings fast ostinato
    s.inst(1,38,vol=110,pan=64,rev=10)     # synth bass
    s.inst(2,61,vol=100,pan=76,rev=50)     # brass section stabs
    s.inst(3,9 if xmas else 62,vol=100 if xmas else 92,pan=64,rev=55)   # lead: glockenspiel / synth brass
    s.inst(4,55,vol=70,pan=64,rev=60)      # orchestra hit on catch every 4 bars
    s.inst(9,0,bank=128,vol=110,rev=25)
    s.prog[9]=(16,128,112,64,20)           # Power kit
    if xmas:
        # one chord per 2/4 measure of Jingle Bells (two per 4/4 bar)
        meas=['D','D','D','D','G','D','E','A','D','D','D','D','G','D','A','D']
        mk=['M','M','M','M','M','M','7','7','M','M','M','M','M','M','7','M']
        halves=[(meas[(2*b)%16],mk[(2*b)%16],meas[(2*b+1)%16],mk[(2*b+1)%16]) for b in range(bars)]
    else:
        prog=['D','B','G','A','D','B','G','A','B','G','D','A','B','G','E','A']
        kinds=['M','m','M','M','M','m','M','M','m','M','M','M','m','M','m','7']
        halves=[(prog[b%16],kinds[b%16],prog[b%16],kinds[b%16]) for b in range(bars)]
    for b in range(bars):
        t=b*4
        ra,ka,rb,kb=halves[b]
        for half,(rn,kd) in enumerate(((ra,ka),(rb,kb))):
            root=R[rn]; cn=chord_notes(root,kd)
            pat=[0,1,2,1, 0,1,2,3]
            for i,p in enumerate(pat):
                nt=cn[p%len(cn)]+24
                s.n(0,t+half*2+i*0.25,nt,0.25,92 if i%4==0 else 70)
            for e in range(4):
                nt=root-12 + (12 if e==3 else 0)
                s.n(1,t+half*2+e*0.5,nt,0.45,118 if (e==0 and half==0) else 88)
            if half==0:
                for nt in cn: s.n(2,t,nt+12,0.6,112)
                if b%4==0:
                    for nt in cn: s.n(4,t,nt+12,0.5,100)
            else:
                for nt in cn: s.n(2,t+2.5,nt+12,0.4,84)
    drums_race(s,bars,xmas)
    if xmas:
        # Jingle Bells chorus (public domain, J. L. Pierpont 1857) in D, 2/4 measures doubled into 4/4 bars
        B,Dh,G,A,C=78,81,74,76,79   # B->F#5, D->A5, G->D5, A->E5, C->G5
        e=0.5;q=1;h=2
        m=[[(B,e),(B,e),(B,q)],[(B,e),(B,e),(B,q)],[(B,e),(Dh,e),(G,0.75),(A,0.25)],[(B,h)],
           [(C,e),(C,e),(C,0.75),(C,0.25)],[(C,e),(B,e),(B,e),(B,0.25),(B,0.25)],[(B,e),(A,e),(A,e),(B,e)],[(A,q),(Dh,q)],
           [(B,e),(B,e),(B,q)],[(B,e),(B,e),(B,q)],[(B,e),(Dh,e),(G,0.75),(A,0.25)],[(B,h)],
           [(C,e),(C,e),(C,0.75),(C,0.25)],[(C,e),(B,e),(B,e),(B,0.25),(B,0.25)],[(Dh,e),(Dh,e),(C,e),(A,e)],[(G,h)]]
        reps=bars//8
        t=0
        for r in range(reps):
            for meas in m:
                for nt,d in meas:
                    s.n(3,t,nt,d*0.95,112); s.n(3,t,nt+12,d*0.9,70); t+=d
    else:
        # original hook on synth brass in bars 5-8 and 13-16
        hook=[(74,1),(76,0.5),(78,1.5),(81,1),  (79,1.5),(78,0.5),(76,2),
              (74,1),(76,0.5),(78,1.5),(83,1),  (81,3),(0,1)]
        for start in (16,48):
            t=start
            for nt,d in hook:
                if nt: s.n(3,t,nt,d*0.9,108); s.n(3,t,nt-12,d*0.9,80)
                t+=d
    secs=bars*60/rate
    if norender: return s
    s.render(name, seconds=round(secs,2))

def lobby_xmas(name, norender=False):
    s=Song(104)
    s.inst(0,8,vol=110,pan=60,rev=60)    # celesta melody
    s.inst(1,45,vol=105,pan=40,rev=40)   # pizzicato strings accompaniment
    s.inst(2,49,vol=70,pan=80,rev=70)    # strings slow pad
    s.inst(3,43,vol=100,pan=64,rev=30)   # contrabass pizz-ish
    s.inst(4,9,vol=75,pan=90,rev=70)     # glockenspiel doubling
    s.prog[9]=(40,128,95,64,40)          # brush kit
    s.tracks[9]=[]
    A4,G4,Fs4,E4,D4,Cs4,B4,Cs5,D5,Gs4,B3=69,67,66,64,62,61,71,73,74,68,59
    mel=[[(A4,1.5),(G4,.5),(Fs4,1),(E4,1)],[(D4,1),(E4,1),(Fs4,1),(D4,1)],[(E4,.5),(Fs4,.5),(G4,.5),(E4,.5),(Fs4,1.5),(E4,.5)],[(D4,1),(Cs4,1),(D4,2)],
         [(A4,1.5),(G4,.5),(Fs4,1),(E4,1)],[(D4,1),(E4,1),(Fs4,1),(D4,1)],[(E4,.5),(Fs4,.5),(G4,.5),(E4,.5),(Fs4,1.5),(E4,.5)],[(D4,1),(Cs4,1),(D4,2)],
         [(E4,1.5),(Fs4,.5),(G4,1),(E4,1)],[(Fs4,1.5),(G4,.5),(A4,1),(E4,1)],[(Fs4,.5),(Gs4,.5),(A4,1),(B4,.5),(Cs5,.5),(D5,1)],[(Cs5,1),(B4,1),(A4,2)],
         [(A4,1.5),(G4,.5),(Fs4,1),(E4,1)],[(D4,1),(E4,1),(Fs4,1),(D4,1)],[(B4,.5),(B4,.5),(B4,.5),(B4,.5),(A4,1.5),(G4,.5)],[(Fs4,1),(E4,1),(D4,2)]]
    harm=[['D'],['D','A'],['D','A'],['A','D'],['D'],['D','A'],['D','A'],['A','D'],['A'],['A','E'],['A','E'],['E','A'],['D'],['D','A'],['G','D'],['A','D']]
    t=0
    for b,meas in enumerate(mel):
        for nt,d in meas:
            s.n(0,t,nt+12,d*0.95,100); s.n(4,t,nt+12,d*0.6,60); t+=d
        hs=harm[b]; 
        for i,c in enumerate(hs):
            span=4/len(hs); tt=b*4+i*span; root=R[c]; cn=chord_notes(root,'M')
            s.n(3,tt,root-12,span*0.45,100)
            if span==4: s.n(3,tt+2,root-5,0.9,90)
            for k in range(int(span)):
                if k%2==1 or span==2 and k==1:
                    for nt in cn: s.n(1,tt+k,nt+12,0.4,80)
            for nt in cn: s.n(2,tt,nt+12,span,60)
        bt=b*4
        for e in range(8):
            s.n(9,bt+e*0.5,83,0.4,95 if e%2==0 else 60)   # jingle bell
        s.n(9,bt,36,0.5,80); s.n(9,bt+1,38,0.5,70); s.n(9,bt+3,38,0.5,75); s.n(9,bt+2,36,0.5,60)
    if norender: return s
    s.render(name, seconds=round(64*60/104,2), lufs=-16)

def lobby_neutral(name, norender=False):
    s=Song(100)
    s.inst(0,4,vol=100,pan=56,rev=45)     # electric piano
    s.inst(1,33,vol=112,pan=64,rev=10)    # fingered bass
    s.inst(2,12,vol=95,pan=80,rev=50)     # marimba hook
    s.inst(3,50,vol=60,pan=40,rev=70)     # synth strings pad
    s.prog[9]=(0,128,100,64,25)
    s.tracks[9]=[]
    prog=[('G',[55,59,62,66]),('E',[52,55,59,62]),('C',[48,52,55,59]),('D',[50,54,57,60])]  # Gmaj7 Em7 Cmaj7 D7
    R2={'G':43,'E':40,'C':36,'D':38}
    hook=[(79,.5),(81,.5),(83,1),(81,.5),(79,.5),(76,1)]
    for b in range(16):
        t=b*4; nm,cn=prog[b%4]
        for x in (0,1.5,2.5): 
            for nt in cn: s.n(0,t+x,nt+12,0.45 if x else 0.9,82)
        r=R2[nm]
        for x,o,d in ((0,0,0.75),(0.75,0,0.25),(1.5,7,0.5),(2.5,12,0.5),(3,10,0.25),(3.5,7,0.5)):
            s.n(1,t+x,r+o,d,105)
        for nt in cn: s.n(3,t,nt+12,4,55)
        if b>=4 and b%2==0:
            tt=t
            for nt,d in hook: s.n(2,tt,nt-12 if nm in('C','D') else nt,d*0.8,95); tt+=d
        s.n(9,t,36,0.5,105); s.n(9,t+2.5,36,0.5,85); s.n(9,t+1,39,0.5,90); s.n(9,t+3,38,0.5,95)
        for e in range(8): s.n(9,t+e*0.5,42 if e!=7 else 46,0.25,72 if e%2 else 88)
        if b>=8:
            for e in range(4): s.n(9,t+e+0.5,54,0.25,55)  # tambourine
    if norender: return s
    s.render(name, seconds=round(64*60/100,2), lufs=-16)

def podium(name, xmas=False):
    s=Song(120)
    s.inst(0,61,vol=118,pan=64,rev=60)   # brass section
    s.inst(1,56,vol=115,pan=50,rev=60)   # trumpet lead
    s.inst(2,47,vol=120,pan=64,rev=50)   # timpani
    s.inst(3,48,vol=100,pan=80,rev=70)   # strings
    s.inst(4,52,vol=85,pan=64,rev=80)    # choir
    s.inst(5,14 if xmas else 9,vol=95,pan=40,rev=70)    # tubular bells / glock
    s.prog[9]=(48,128,115,64,60)         # orchestra kit
    s.tracks[9]=[]
    # timpani roll crescendo on A (1.5 bars)
    for i in range(24): s.n(2,i*0.25,45,0.25,50+i*3)
    # fanfare: D D D A | D(high) held
    t=6
    fan=[(62,0.33),(62,0.33),(62,0.34),(69,1),(74,0.5),(69,0.5),(74,4)]
    tt=t
    for nt,d in fan:
        s.n(1,tt,nt+12,d*0.95,120); tt+=d
    chords=[(6,[50,57,62,66]),(7,[50,57,62,66]),(8,[55,59,62,67]),(8.5,[57,61,64,69]),(9,[50,57,62,66,69,74])]
    for i,(bt,cn) in enumerate(chords):
        d=(chords[i+1][0]-bt) if i+1<len(chords) else 4
        for nt in cn: s.n(0,bt,nt,d*0.95,118); s.n(3,bt,nt+12,d,95)
        if i==len(chords)-1:
            for nt in cn: s.n(4,bt,nt+12,d,100)
    s.n(2,6,38,0.5,127); s.n(2,9,38,0.5,127); s.n(2,9,50,0.5,110)
    for x in (9,9.5,10,10.5,11,11.5): s.n(2,x,38 if x%1==0 else 45,0.3,100)
    s.n(9,6,49,3,120); s.n(9,9,49,4,127); s.n(9,9,57,4,110); s.n(9,6,36,0.5,120); s.n(9,9,36,0.5,127)
    bells=[86,81,78,74] if not xmas else [74,69,66,62]
    for i,nt in enumerate(bells): s.n(5,9+i*0.25,nt,1.5,100)
    if xmas:
        for e in range(12): s.n(9,9+e*0.25,83,0.25,110 if e%2==0 else 80)
    s.render(name, seconds=8.5, lufs=-13)

if __name__=='__main__':
    race('race-24spm', 24)
    race('race-30spm', 30)
    race('race-xmas-24spm', 24, xmas=True)
    lobby_xmas('lobby-xmas')
    lobby_neutral('lobby')
    podium('winner-fanfare')
    podium('winner-fanfare-xmas', xmas=True)
