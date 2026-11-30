// One place for every volume. Sound effects go through sfxGain; when the voice speaks,
// duck() lowers them so the call is clear.

export const volumes = {
  master: 0.9,
  sfx: 0.7,
  duckedSfx: 0.3,   // sfx level while the voice is speaking
  voice: 1.0,       // speechSynthesis volume (0..1)
  jingle: 0.25,     // lobby jingle loop
  stinger: 0.8,     // recorded transition sounds (not lowered while the voice speaks)
};

let ctx: AudioContext | null = null;
let master: GainNode;
let sfx: GainNode;
let music: GainNode;
let stinger: GainNode;

/** The AudioContext can only start after a key press or click (browser rule), so create it lazily. */
export function audio(): { ctx: AudioContext; sfx: GainNode; music: GainNode; stinger: GainNode } | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = volumes.master;
    master.connect(ctx.destination);
    sfx = ctx.createGain();
    sfx.gain.value = volumes.sfx;
    sfx.connect(master);
    music = ctx.createGain();
    music.gain.value = volumes.jingle;
    music.connect(master);
    stinger = ctx.createGain();
    stinger.gain.value = volumes.stinger;
    stinger.connect(master);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return { ctx, sfx, music, stinger };
}

/** Lower (true) or restore (false) sound effects and the jingle while the voice speaks. */
export function duck(on: boolean) {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime;
  a.sfx.gain.setTargetAtTime(on ? volumes.duckedSfx : volumes.sfx, t, 0.05);
  a.music.gain.setTargetAtTime(on ? volumes.jingle * 0.3 : volumes.jingle, t, 0.1);
}

export function setMusicLevel(level: number) {
  const a = audio();
  if (a) a.music.gain.setTargetAtTime(level, a.ctx.currentTime, 0.2);
}
