# The five transition sounds (src/assets/sfx/transition-*.ogg), made the same way as the music and
# the other effects: orchestral parts played by FluidSynth with the MuseScore General sound library,
# plus whooshes, slide whistle and pops made here with numpy. Each part is rendered on its own and then
# mixed, panned and mastered, so the sleigh bells can travel left to right with the sleigh, etc.
#
# Every time below is in seconds from the moment the animation starts (src/ui/styles.css,
# "Transitions"). The card's parts appear at 1.99 s.
#
# Run:  python3 tools/audio/transitions.py [out_dir]     (default out_dir: src/assets/sfx)
# Needs: numpy, scipy, soundfile, mido, fluidsynth, ffmpeg, MuseScore_General_Full.sf3.
import os, sys, subprocess, tempfile
import numpy as np, soundfile as sf, mido
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve

SR = 48000
SF = '/usr/share/sounds/sf3/MuseScore_General_Full.sf3'
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '../../src/assets/sfx')
TMP = tempfile.mkdtemp(prefix='tr-')
rng = np.random.default_rng(7)

# ---------------------------------------------------------------- FluidSynth parts
DRUMS = 'drums'

def part(prog, notes, secs, vol=110, rev=50, gain=0.7, cc=None):
    """Render one instrument. notes = [(start_s, midi_note, dur_s, velocity)]. prog = GM program
    number, or DRUMS for the percussion channel. Returns a stereo array secs long."""
    ch = 9 if prog == DRUMS else 0
    mf = mido.MidiFile(ticks_per_beat=480)
    tr = mido.MidiTrack(); mf.tracks.append(tr)
    tr.append(mido.MetaMessage('set_tempo', tempo=1_000_000))  # 60 bpm: 1 beat = 1 s
    ev = [(0, mido.Message('control_change', channel=ch, control=7, value=vol)),
          (0, mido.Message('control_change', channel=ch, control=91, value=rev)),
          (0, mido.Message('control_change', channel=ch, control=93, value=0))]
    if ch != 9:
        ev.append((0, mido.Message('program_change', channel=ch, program=prog)))
    for t, c, v in (cc or []):
        ev.append((int(t * 480), mido.Message('control_change', channel=ch, control=c, value=v)))
    for s, n, d, v in notes:
        ev.append((int(s * 480), mido.Message('note_on', channel=ch, note=n, velocity=max(1, min(127, v)))))
        ev.append((int((s + d) * 480), mido.Message('note_off', channel=ch, note=n, velocity=0)))
    ev.sort(key=lambda e: (e[0], 0 if e[1].type == 'control_change' else (1 if e[1].type == 'note_off' else 2)))
    last = 0
    for tk, m in ev:
        tr.append(m.copy(time=tk - last)); last = tk
    tr.append(mido.MetaMessage('end_of_track', time=int(secs * 480) + 480))
    mid = os.path.join(TMP, 'p.mid'); wav = os.path.join(TMP, 'p.wav')
    mf.save(mid)
    subprocess.run(['fluidsynth', '-ni', '-q', '-g', str(gain), '-r', str(SR), '-R', '1', '-C', '0',
                    '-F', wav, SF, mid], check=True, stderr=subprocess.DEVNULL)
    x, sr = sf.read(wav)
    assert sr == SR
    if x.ndim == 1: x = np.stack([x, x], 1)
    n = int(secs * SR)
    return np.vstack([x, np.zeros((max(0, n - len(x)), 2))])[:n]

# ---------------------------------------------------------------- numpy helpers
def T(secs): return np.arange(int(secs * SR)) / SR

def buf(secs): return np.zeros((int(secs * SR), 2))

def place(out, x, at, g=1.0):
    i = int(at * SR)
    if x.ndim == 1: x = np.stack([x, x], 1)
    k = min(len(x), len(out) - i)
    out[i:i + k] += x[:k] * g

def lp(x, f, order=2): return sosfilt(butter(order, f, 'low', fs=SR, output='sos'), x, axis=0)
def hp(x, f, order=2): return sosfilt(butter(order, f, 'high', fs=SR, output='sos'), x, axis=0)

def pan_curve(x, p):
    """Equal-power pan; p is -1 (left) .. +1 (right), a number or one value per sample."""
    m = x if x.ndim == 1 else x.mean(1)
    a = (np.asarray(p) + 1) * np.pi / 4
    return np.stack([m * np.cos(a), m * np.sin(a)], 1) * np.sqrt(2)

def autopan(x, p):
    """Move a stereo part: keep half its width, steer the rest."""
    return 0.5 * x + 0.5 * pan_curve(x, p)

def sweep_filter(noise, f_lo, f_hi, curve, q=1.2, block=256):
    """Band-pass noise whose centre follows curve (0..1 per sample) between f_lo and f_hi."""
    out = np.zeros_like(noise)
    zi = None
    for i in range(0, len(noise), block):
        c = curve[min(i + block // 2, len(curve) - 1)]
        f = f_lo * (f_hi / f_lo) ** c
        bw = f / q
        sos = butter(1, [max(20, f - bw / 2), min(SR / 2 - 100, f + bw / 2)], 'band', fs=SR, output='sos')
        if zi is None: zi = np.zeros((sos.shape[0], 2))
        y, zi = sosfilt(sos, noise[i:i + block], zi=zi)
        out[i:i + block] = y
    return out

def whoosh(secs, peak_at, f_lo=180, f_hi=2600, pan_from=-0.9, pan_to=0.9, body=0.7):
    """A full whoosh: air that rises to its peak and falls away, with a low 'body' under it so it is
    felt, not only heard. The pan follows the moving object."""
    t = T(secs); n = len(t)
    up = np.clip(t / peak_at, 0, 1); down = np.clip((secs - t) / (secs - peak_at), 0, 1)
    env = np.where(t < peak_at, up ** 2.2, down ** 1.6)
    curve = np.where(t < peak_at, up ** 1.5, down ** 0.8)   # brightest at the peak (doppler)
    air = sweep_filter(rng.standard_normal(n), f_lo, f_hi, curve, q=1.5)
    air = air / (np.abs(air).max() + 1e-9)
    low = lp(rng.standard_normal(n), 220, 4); low = low / (np.abs(low).max() + 1e-9)
    sig = (air * 0.9 + low * body) * env
    p = pan_from + (pan_to - pan_from) * np.clip(t / secs, 0, 1)
    # left and right hear it a moment apart, which makes it wider
    st = pan_curve(sig, p)
    d = int(0.0007 * SR); st[d:, 1] = 0.6 * st[d:, 1] + 0.4 * st[:-d, 1]
    return st / (np.abs(st).max() + 1e-9)

def boom(secs=1.2, f0=70, f1=38, g=1.0):
    """A sub hit: a falling sine with a soft click on top."""
    t = T(secs)
    f = f1 + (f0 - f1) * np.exp(-t * 9)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 4.5)
    s += lp(rng.standard_normal(len(t)), 1500) * np.exp(-t * 60) * 0.4
    return s * g

def pop(g=1.0):
    """A balloon pop: a sharp burst of noise with a short room."""
    t = T(0.35)
    n = rng.standard_normal(len(t)) * np.exp(-t * 55)
    n = hp(n, 300) + lp(rng.standard_normal(len(t)), 900) * np.exp(-t * 30) * 0.8
    return n / np.abs(n).max() * g

def slide_whistle(secs, f_from, f_to, g=1.0):
    """A slide whistle: nearly a pure tone with a little breath and vibrato, gliding down."""
    t = T(secs)
    c = (t / secs) ** 1.4
    f = f_from * (f_to / f_from) ** c * (1 + 0.012 * np.sin(2 * np.pi * 6 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    tone = np.sin(ph) + 0.12 * np.sin(2 * ph) + 0.03 * np.sin(3 * ph)
    breath = sweep_filter(rng.standard_normal(len(t)), 600, 4000, np.clip(1 - c, 0, 1), q=2.5)
    breath /= np.abs(breath).max()
    env = np.minimum(1, t / 0.04) * np.minimum(1, (secs - t) / 0.05)
    return (tone * 0.85 + breath * 0.12) * env * g

def boing(secs, f0, g=1.0):
    """A cartoon spring: a tone that wobbles in pitch and dies away."""
    t = T(secs)
    f = f0 * (1 + 0.35 * np.sin(2 * np.pi * 14 * t) * np.exp(-t * 5)) * (1 + 0.25 * np.exp(-t * 12))
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = (np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.15 * np.sin(3.01 * ph)) * np.exp(-t * 5)
    return lp(s, 3000) * g

def room(x, secs=1.6, wet=0.18, bright=5000):
    """A short, smooth reverb tail that glues the layers into one sound."""
    n = int(secs * SR); t = np.arange(n) / SR
    ir = np.stack([rng.standard_normal(n), rng.standard_normal(n)], 1) * np.exp(-t * 6.9 / secs)[:, None]
    ir = lp(ir, bright); ir[:int(0.012 * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum(0))
    tail = np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1)
    return x + tail * wet

def lufs_of(path):
    r = subprocess.run(['ffmpeg', '-i', path, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    i = r.rfind('I:'); return float(r[i + 2:].split('LUFS')[0])

def master(x, name, lufs=-11.5):
    """Finish a mix: trim the low rumble, a little warmth and air, gentle glue compression, then
    match loudness (measured, two passes) and limit the peaks to -1 dB. Writes 48 kHz stereo Ogg."""
    n = int(0.03 * SR); x = x.copy(); x[-n:] *= np.linspace(1, 0, n)[:, None]
    wav = os.path.join(TMP, name + '.wav'); sf.write(wav, x.astype(np.float32), SR)
    glued = os.path.join(TMP, name + '.glued.wav')
    af = ('highpass=f=35:poles=2,'
          'bass=g=1.5:f=120:w=0.7,treble=g=2:f=8000:w=0.7,'
          'acompressor=threshold=-16dB:ratio=2.5:attack=8:release=180:makeup=1.5')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af', af, '-c:a', 'pcm_f32le', glued], check=True)
    g = lufs - lufs_of(glued)
    out = os.path.join(OUT, name + '.ogg')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', glued, '-af',
                    f'volume={g:.2f}dB,alimiter=limit=0.84:attack=2:release=60:level=false',
                    '-c:a', 'libvorbis', '-q:a', '6', out], check=True)
    print(name, round(len(x) / SR, 2), 's,', round(lufs_of(out), 1), 'LUFS ->', out)

# D major, like the music.
D3, D4, D5 = 50, 62, 74

# ---------------------------------------------------------------- sleigh (2.38 s fly, centre at 1.19 s)
def sleigh():
    L = 2.75; out = buf(L)
    # Sleigh bells all the way across, shaken on the beat, riding left to right with the sleigh.
    bells = part(DRUMS, [(0.05 + i * 0.125, 83, 0.12, 118 if i % 2 == 0 else 88) for i in range(18)], L, rev=40)
    bells += part(DRUMS, [(0.05 + i * 0.25, 81, 0.2, 70) for i in range(9)], L, rev=40) * 0.5  # triangle
    t = T(L); p = np.clip((t - 0.1) / 2.3, 0, 1) * 1.8 - 0.9
    place(out, autopan(bells, p), 0, 0.9)
    # Strings and harp run up while it flies in, a celesta sparkle trail behind it.
    run = [D4, 64, 66, 67, 69, 71, 73, D5, 76, 78, 79, 81]
    place(out, part(48, [(0.1 + i * 0.075, n, 0.4, 85 + i * 3) for i, n in enumerate(run)] +
                    [(1.0, D5, 1.1, 110), (1.0, 78, 1.1, 105), (1.0, 81, 1.1, 105)], L, rev=60), 0, 0.8)
    place(out, part(46, [(0.1 + i * 0.05, n, 0.6, 100) for i, n in enumerate(run + [86, 88, 90])], L, rev=70), 0, 0.6)
    place(out, autopan(part(8, [(0.7 + i * 0.09, n, 0.6, 105) for i, n in enumerate([86, 90, 93, 98, 93, 98, 102])], L, rev=80), p), 0, 0.55)
    # Whoosh as it passes the middle, and a low hit under it.
    place(out, whoosh(2.3, 1.15, pan_from=-0.9, pan_to=0.9, body=0.55), 0.05, 0.45)
    place(out, boom(1.0, 80, 45), 1.12, 0.35)
    # Brass "ta-daa" with a crash as the card arrives.
    place(out, part(61, [(0, n, 0.25, 112) for n in (D4, 66, 69)] + [(0.3, n, 0.6, 124) for n in (D4, 66, 69, D5)], 1.2, rev=50), 1.62, 0.95)
    place(out, part(DRUMS, [(0.3, 49, 1, 110), (0.3, 36, 0.3, 120), (0.0, 38, 0.1, 95), (0.15, 38, 0.1, 105)], 1.2, rev=40), 1.62, 0.8)
    master(room(out, wet=0.14), 'transition-sleigh')

# ---------------------------------------------------------------- snow burst (flakes fly out 0-2.38 s, banner pops at ~0.8 s)
def snow():
    L = 2.75; out = buf(L)
    # The burst: a soft boom and a wide airy blast from the middle outwards.
    place(out, boom(1.4, 60, 35), 0.02, 0.35)
    w = whoosh(1.9, 0.18, f_lo=400, f_hi=6000, pan_from=0, pan_to=0, body=0.35)
    wide = np.stack([w[:, 0], np.roll(w[:, 1], int(0.012 * SR))], 1)  # decorrelated: fills the room
    place(out, wide, 0.0, 0.45)
    # A cymbal swell into the burst, then a shimmer of celesta, glockenspiel and tinkle bell falling like snow.
    place(out, part(DRUMS, [(0.0, 49, 1.5, 100), (0.0, 55, 1.0, 90)], L, rev=60), 0, 0.5)
    fall = [98, 93, 90, 86, 81, 78, 74, 69, 66, 62]
    place(out, part(8, [(0.05 + i * 0.07, n, 0.6, 112 - i * 3) for i, n in enumerate(fall)], L, rev=90), 0, 0.7)
    place(out, part(9, [(0.08 + i * 0.07, n, 0.5, 100 - i * 3) for i, n in enumerate(fall)], L, rev=90), 0, 0.45)
    place(out, part(112, [(0.0, 98, 1.0, 110), (0.35, 105, 0.8, 90)], L, rev=90), 0, 0.4)
    # Choir and soft strings hold a wintry chord under it all.
    chord = [D4, 66, 69, D5]
    place(out, part(52, [(0.05, n, 2.2, 95) for n in chord], L, rev=80), 0, 0.55)
    place(out, part(49, [(0.05, n - 12, 2.2, 90) for n in chord], L, rev=70), 0, 0.5)
    # A bell-like "ding" with the banner, and a sparkle up into the card.
    place(out, part(14, [(0.0, D5, 1.6, 110), (0.0, 81, 1.6, 90)], 1.8, rev=70), 0.78, 0.6)
    place(out, part(9, [(i * 0.06, n, 0.4, 100) for i, n in enumerate([86, 90, 93, 98])], 1.0, rev=80), 1.75, 0.45)
    master(room(out, wet=0.2, secs=2.0), 'transition-snow')

# ---------------------------------------------------------------- present (falls 0-0.63 s, wobbles, bursts at 1.33 s)
def gift():
    L = 2.7; out = buf(L)
    # Falls: a slide whistle down, over a pizzicato run down.
    place(out, slide_whistle(0.62, 1900, 520), 0.0, 0.5)
    place(out, part(45, [(i * 0.06, n, 0.2, 100) for i, n in enumerate([86, 83, 81, 78, 76, 74, 71, 69, 66, 62])], 0.8, rev=40), 0, 0.5)
    # Lands at 0.63 s: timpani, kick, a woody thump and a low hit.
    place(out, part(47, [(0.0, 38, 0.6, 127), (0.0, 50, 0.6, 110)], 1.0, rev=40), 0.62, 0.9)
    place(out, part(DRUMS, [(0.0, 36, 0.3, 127), (0.0, 41, 0.3, 110), (0.0, 76, 0.2, 110)], 1.0, rev=30), 0.62, 0.8)
    place(out, boom(0.8, 90, 45), 0.62, 0.55)
    # Wobbles (1.0-1.3 s): springy boings and woodblocks left, right, left.
    place(out, pan_curve(boing(0.45, 330), -0.5), 1.0, 0.35)
    place(out, pan_curve(boing(0.45, 392), 0.5), 1.11, 0.32)
    place(out, pan_curve(boing(0.4, 440), -0.3), 1.22, 0.3)
    place(out, part(DRUMS, [(0.0, 76, 0.1, 110), (0.11, 77, 0.1, 110), (0.22, 76, 0.1, 115)], 0.6, rev=30), 1.0, 0.6)
    # Bursts open at 1.33 s: a pop, an orchestra hit, a crash, then a brass "ta-da" and a sparkle.
    place(out, pop(), 1.33, 0.6)
    place(out, part(55, [(0.0, n, 0.5, 120) for n in (D4, 66, 69, D5)], 1.0, rev=50), 1.33, 0.7)
    place(out, part(DRUMS, [(0.0, 57, 1.2, 115), (0.0, 36, 0.3, 120), (0.0, 38, 0.2, 110)], 1.4, rev=40), 1.33, 0.75)
    place(out, part(56, [(0.0, 69, 0.12, 115), (0.13, 74, 0.6, 125)], 1.2, rev=50), 1.42, 0.6)
    place(out, part(61, [(0.13, n, 0.7, 118) for n in (D4, 66, 69)], 1.2, rev=50), 1.42, 0.7)
    place(out, part(9, [(i * 0.05, n, 0.4, 100) for i, n in enumerate([86, 90, 93, 98, 102])], 1.0, rev=80), 1.4, 0.4)
    master(room(out, wet=0.15), 'transition-gift')

# ---------------------------------------------------------------- candy-cane wipe (2.28 s, fastest in the middle)
def stripes():
    L = 2.65; out = buf(L)
    # The big swoosh sweeps with the stripes, with a reverse-cymbal swell into it.
    place(out, whoosh(2.2, 1.1, f_lo=180, f_hi=3200, pan_from=-1, pan_to=1, body=0.4), 0.05, 0.55)
    place(out, part(119, [(0.0, 60, 1.05, 110)], 1.4, rev=40), 0.1, 0.35)
    # A funky horn line: "ba-da-ba-bap" as each stripe flashes past, snare and toms underneath.
    hits = [0.78, 0.9, 1.02, 1.26]
    line = [69, 71, 73, 74]
    place(out, part(61, [(h, n, 0.1 if i < 3 else 0.45, 118 + i * 2) for i, (h, n) in enumerate(zip(hits, line))] +
                    [(h, n - 9, 0.1 if i < 3 else 0.45, 110) for i, (h, n) in enumerate(zip(hits, line))], L, rev=40), 0, 0.85)
    place(out, part(66, [(h, n + 12, 0.1 if i < 3 else 0.45, 110) for i, (h, n) in enumerate(zip(hits, line))], L, rev=40), 0, 0.45)
    place(out, part(DRUMS, [(0.3, 41, 0.1, 100), (0.42, 43, 0.1, 105), (0.54, 45, 0.1, 110), (0.66, 48, 0.1, 118)] +
                    [(h, 38, 0.1, 115) for h in hits] + [(1.26, 49, 1.2, 115), (1.26, 36, 0.3, 125)], L, rev=40), 0, 0.8)
    place(out, part(33, [(1.26, D3 - 12, 0.5, 120)], L, rev=20), 0, 0.6)  # bass
    place(out, boom(0.9, 75, 42), 1.26, 0.25)
    master(room(out, wet=0.12), 'transition-stripes')

# ---------------------------------------------------------------- final event (drum roll to 1.06 s, gold wipe to 3.04 s)
def final(cheer_path):
    L = 3.7; out = buf(L)
    # A snare roll that speeds up and swells, timpani rolling up with it.
    roll = []; t = 0.0; k = 0
    while t < 1.04:
        roll.append((t, 38, 0.05, int(70 + 50 * t / 1.04))); t += 0.085 - 0.055 * (t / 1.04); k += 1
    place(out, part(DRUMS, roll, 1.4, rev=40), 0, 0.75)
    place(out, part(47, [(i * 0.07, 45 if i % 2 else 38, 0.07, int(60 + 60 * i / 15)) for i in range(15)], 1.4, rev=50), 0, 0.6)
    place(out, part(119, [(0.0, 60, 1.06, 115)], 1.4, rev=40), 0.0, 0.3)
    place(out, whoosh(1.1, 1.0, f_lo=200, f_hi=5000, pan_from=-0.3, pan_to=0.3, body=0.5), 0, 0.3)
    # 1.06 s: the hit. Crash, kick, timpani, orchestra hit, a deep boom.
    hit = 1.06
    place(out, part(DRUMS, [(0, 49, 2, 127), (0, 57, 2, 115), (0, 36, 0.4, 127), (0, 38, 0.2, 120)], 2.6, rev=50), hit, 0.85)
    place(out, part(47, [(0, 38, 1.0, 127)], 1.6, rev=50), hit, 0.8)
    place(out, part(55, [(0, n, 0.6, 125) for n in (D4, 66, 69, D5)], 1.2, rev=50), hit, 0.65)
    place(out, boom(1.6, 70, 36), hit, 0.6)
    # A proper brass fanfare over the gold wipe.
    fan = [(0.0, [D4, 66, 69], 0.14), (0.16, [D4, 66, 69], 0.14), (0.32, [D4, 66, 69], 0.14),
           (0.48, [66, 69, D5], 0.5), (1.0, [64, 67, 71], 0.28), (1.3, [66, 69, D5], 1.2)]
    tpt = [(s, max(ns) + (12 if i in (3, 5) else 0) - (0 if i in (3, 5) else 0), d, 122) for i, (s, ns, d) in enumerate(fan)]
    place(out, part(61, [(s, n, d, 120) for s, ns, d in fan for n in ns], 2.6, rev=60), hit + 0.08, 0.85)
    place(out, part(56, [(s, n, d, v) for s, n, d, v in tpt], 2.6, rev=60), hit + 0.08, 0.5)
    place(out, part(48, [(1.3, n, 1.3, 110) for n in (D3, D4, 66, 69, D5)], 2.6, rev=70), hit + 0.08, 0.55)
    place(out, part(47, [(1.3, 38, 0.5, 120), (1.3 + 0.1, 38, 0.5, 100), (1.3 + 0.2, 38, 0.5, 127)], 2.6, rev=50), hit + 0.08, 0.6)
    place(out, part(DRUMS, [(1.5, 49, 1.2, 120), (1.5, 36, 0.3, 120)], 2.6, rev=50), hit + 0.08, 0.6)
    # The crowd goes up with it (the game's own recorded cheer, faded in under the fanfare).
    c, sr = sf.read(cheer_path); assert sr in (44100, 48000)
    if sr != SR:
        idx = np.arange(0, len(c) - 1, sr / SR); c = np.stack([np.interp(idx, np.arange(len(c)), c[:, ch]) for ch in range(2)], 1)
    c = c[:int((L - hit - 0.2) * SR)]
    c *= np.minimum(1, np.arange(len(c)) / (0.5 * SR))[:, None]
    place(out, c, hit + 0.2, 0.35)
    master(room(out, wet=0.16, secs=2.0), 'transition-final', lufs=-11.0)

if __name__ == '__main__':
    which = sys.argv[2:] or ['sleigh', 'snow', 'gift', 'stripes', 'final']
    cheer = os.path.join(os.path.dirname(__file__), '../../src/assets/sfx/cheer.ogg')
    for w in which:
        final(cheer) if w == 'final' else globals()[w]()
    print('work files in', TMP)
