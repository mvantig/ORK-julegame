"""Record every announcer line with a free, offline voice (Kokoro-82M, Apache 2.0).

    DUMP_VOICE=/tmp/voice-lines.json npx vitest run tests/voiceDump.test.ts
    python3 tools/audio/voice.py /tmp/voice-lines.json santa
    python3 tools/audio/voice.py /tmp/voice-lines.json announcer

Needs: pip install kokoro-onnx soundfile, plus ffmpeg. The model files (kokoro-v1.0.onnx and
voices-v1.0.bin) come from https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0);
put them in KOKORO_DIR (default /tmp/kok).

Writes src/assets/voice/<pack>/NNN.ogg and src/assets/voice/<pack>/index.json (line key -> file).
"""
import json, os, re, subprocess, sys, tempfile
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
KDIR = os.environ.get('KOKORO_DIR', '/tmp/kok')

# Each pack: a Kokoro voice, its speed, and an ffmpeg sound chain. Both end loudness-matched.
PACKS = {
    # Deep, warm and jolly. Slower, a little more bass and a small room around him.
    'santa': dict(voice='am_santa', lang='en-us', speed=1.0,
                  chain='highpass=f=70,equalizer=f=180:t=q:w=1:g=2,equalizer=f=3000:t=q:w=1.2:g=3,'
                        'acompressor=threshold=-22dB:ratio=3:attack=5:release=90:makeup=2,'
                        'aecho=0.8:0.5:28|47:0.12|0.07'),
    # Neutral sports announcer for any time of year.
    'announcer': dict(voice='am_michael', lang='en-us', speed=1.1,
                      chain='highpass=f=90,equalizer=f=3000:t=q:w=1.2:g=3,'
                            'acompressor=threshold=-22dB:ratio=3:attack=5:release=80:makeup=2'),
}

# Lines Santa says with a "Ho ho ho!" (by key). The game shows and matches the plain line.
SANTA_HO = {'welcome to erg party', 'and the winners are', 'everybody made it presents for all',
            'the snowball made it to the sleigh', 'you win merry christmas', 'new personal best',
            'team cup full great rowing everyone'}


def spoken(text, key, pack):
    """What the voice actually reads: units written out, and Santa's extra ho ho ho."""
    s = text.replace('…', '...').replace('"', '')
    s = re.sub(r'(\d) ?m\b', r'\1 metres', s)
    s = s.replace('km/h', 'kilometres per hour').replace(' s per ', ' seconds per ')
    s = re.sub(r'\((.*?)\)', r', \1,', s)
    s = s.replace('Erg Party', 'Erg Party')
    if pack == 'santa' and key in SANTA_HO:
        s = (s + ' Ho ho ho!') if key in ('you win merry christmas', 'new personal best') else ('Ho ho ho! ' + s)
    return s


def trim(x, sr, thr=0.01, pad=0.04):
    idx = np.where(np.abs(x) > thr)[0]
    if len(idx) == 0:
        return x
    a = max(0, idx[0] - int(pad * sr)); b = min(len(x), idx[-1] + int(pad * 2 * sr))
    return x[a:b]


def main():
    lines = json.load(open(sys.argv[1]))
    pack = sys.argv[2]
    cfg = PACKS[pack]
    out = os.path.join(REPO, 'src', 'assets', 'voice', pack)
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        os.remove(os.path.join(out, f))
    k = Kokoro(os.path.join(KDIR, 'kokoro-v1.0.onnx'), os.path.join(KDIR, 'voices-v1.0.bin'))
    index = {}
    tmp = tempfile.mkdtemp()
    for i, line in enumerate(lines):
        name = f'{i:03d}.ogg'
        audio, sr = k.create(spoken(line['text'], line['key'], pack), voice=cfg['voice'], speed=cfg['speed'], lang=cfg['lang'])
        audio = trim(audio, sr)
        wav = os.path.join(tmp, 'a.wav')
        sf.write(wav, audio, sr)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af',
                        cfg['chain'] + ',loudnorm=I=-16:TP=-1.5:LRA=7,aresample=48000',
                        '-ac', '1', '-c:a', 'libopus', '-b:a', '32k', os.path.join(out, name)], check=True)
        index[line['key']] = name
        if i % 25 == 0:
            print(pack, i, '/', len(lines), flush=True)
    json.dump(index, open(os.path.join(out, 'index.json'), 'w'), indent=0, sort_keys=True)
    print('done', pack, len(index))


if __name__ == '__main__':
    main()
