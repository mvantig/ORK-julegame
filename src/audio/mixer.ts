// One place for every volume. Sound effects go through sfxGain; when the voice speaks,
// duck() lowers them so the call is clear.
//
// Everything (effects, music, transitions, cheers) then goes through one "loud-room" chain before
// the speakers: a little EQ, a compressor that evens quiet and loud sounds out, a make-up gain and a
// limiter so nothing distorts. The Room setting picks how hard that chain works:
//   home      - gentle, close to the raw sounds (a living room, headphones)
//   boathouse - punchy and loud: less bass (it only muddies a big room and eats speaker power), more
//               "presence" around 2.5 kHz so beeps and cheers cut through talking and ergs, and
//               everything squeezed to one strong level.
// The recorded announcer (Santa or the all-year voice) goes through it too. The computer's own voice
// (speechSynthesis) cannot be routed through Web Audio, so it is not affected; it stays at its own
// maximum and the effects duck under it.
export type Room = 'home' | 'boathouse';

export const volumes = {
  master: 0.9,
  sfx: 0.7,
  duckedSfx: 0.3,   // sfx level while the voice is speaking
  voice: 1.0,       // speechSynthesis volume (0..1)
  recordedVoice: 1.0, // recorded announcer (Santa / announcer) through the room chain
  jingle: 0.25,     // lobby jingle loop
  stinger: 0.8,     // recorded transition sounds (not lowered while the voice speaks)
};

interface RoomPreset {
  lowShelfDb: number;   // at 160 Hz
  presenceDb: number;   // at 2.5 kHz
  threshold: number;    // compressor, dB
  ratio: number;
  knee: number;
  makeupDb: number;     // added after the compressor, caught by the limiter
  duckedSfx: number;    // effects level under the voice
}

export const ROOMS: Record<Room, RoomPreset> = {
  home:      { lowShelfDb: 0,  presenceDb: 0, threshold: -12, ratio: 3, knee: 8,  makeupDb: 2, duckedSfx: 0.3 },
  boathouse: { lowShelfDb: -5, presenceDb: 4, threshold: -26, ratio: 8, knee: 10, makeupDb: 9, duckedSfx: 0.45 },
};

let room: Room = 'boathouse';
let ctx: AudioContext | null = null;
let master: GainNode;
let sfx: GainNode;
let music: GainNode;
let stinger: GainNode;
let voice: GainNode;
let low: BiquadFilterNode;
let presence: BiquadFilterNode;
let comp: DynamicsCompressorNode;
let makeup: GainNode;
// The player's own mix from Settings: music and effects each on/off with a volume (0..1).
// Every effect (beeps, cheers, transitions) passes effectsUser; all music passes musicUser.
let musicUser: GainNode;
let effectsUser: GainNode;
export interface UserMix { musicOn: boolean; musicVolume: number; sfxOn: boolean; sfxVolume: number }
let userMix: UserMix = { musicOn: true, musicVolume: 0.8, sfxOn: true, sfxVolume: 0.8 };
/** Slider position (0..1) to gain: a curve, so the slider's middle sounds like half as loud. */
export const sliderGain = (v: number) => Math.pow(Math.max(0, Math.min(1, v)), 2) * 1.5625;  // 0.8 -> 1.0

const dbToGain = (db: number) => Math.pow(10, db / 20);

function applyRoom() {
  if (!ctx) return;
  const p = ROOMS[room];
  const t = ctx.currentTime;
  low.gain.setTargetAtTime(p.lowShelfDb, t, 0.05);
  presence.gain.setTargetAtTime(p.presenceDb, t, 0.05);
  comp.threshold.setTargetAtTime(p.threshold, t, 0.05);
  comp.ratio.setTargetAtTime(p.ratio, t, 0.05);
  comp.knee.setTargetAtTime(p.knee, t, 0.05);
  makeup.gain.setTargetAtTime(dbToGain(p.makeupDb), t, 0.05);
}

/** The AudioContext can only start after a key press or click (browser rule), so create it lazily. */
export function audio(): { ctx: AudioContext; sfx: GainNode; music: GainNode; stinger: GainNode; voice: GainNode } | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    // master -> low shelf -> presence -> compressor -> make-up -> limiter -> speakers
    master = ctx.createGain();
    master.gain.value = volumes.master;
    low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 160;
    presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2500;
    presence.Q.value = 0.8;
    comp = ctx.createDynamicsCompressor();
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    makeup = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.08;
    const out = ctx.createGain();
    out.gain.value = 0.95;
    master.connect(low).connect(presence).connect(comp).connect(makeup).connect(limiter).connect(out).connect(ctx.destination);

    musicUser = ctx.createGain();
    musicUser.connect(master);
    effectsUser = ctx.createGain();
    effectsUser.connect(master);
    sfx = ctx.createGain();
    sfx.gain.value = volumes.sfx;
    sfx.connect(effectsUser);
    music = ctx.createGain();
    music.gain.value = volumes.jingle;
    music.connect(musicUser);
    stinger = ctx.createGain();
    stinger.gain.value = volumes.stinger;
    stinger.connect(effectsUser);
    // The recorded announcer: its own bus (Voice calls on/off is separate from effects), through the
    // room chain so it gets the same boathouse punch as everything else.
    voice = ctx.createGain();
    voice.gain.value = volumes.recordedVoice;
    voice.connect(master);
    applyRoom();
    applyUserMix();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return { ctx, sfx, music, stinger, voice };
}

function applyUserMix() {
  if (!ctx) return;
  const t = ctx.currentTime;
  musicUser.gain.setTargetAtTime(userMix.musicOn ? sliderGain(userMix.musicVolume) : 0, t, 0.05);
  effectsUser.gain.setTargetAtTime(userMix.sfxOn ? sliderGain(userMix.sfxVolume) : 0, t, 0.05);
}

/** Music and effects on/off and volume, from Settings. Safe to call before sound has started. */
export function setUserMix(m: UserMix) {
  userMix = { ...m };
  applyUserMix();
}

/** Living room (gentle) or boathouse (loud and punchy). Safe to call before sound has started. */
export function setRoom(r: Room) {
  room = r;
  applyRoom();
}

/** Lower (true) or restore (false) sound effects and the jingle while the voice speaks. */
export function duck(on: boolean) {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime;
  a.sfx.gain.setTargetAtTime(on ? ROOMS[room].duckedSfx : volumes.sfx, t, 0.05);
  a.music.gain.setTargetAtTime(on ? volumes.jingle * 0.3 : volumes.jingle, t, 0.1);
}

export function setMusicLevel(level: number) {
  const a = audio();
  if (a) a.music.gain.setTargetAtTime(level, a.ctx.currentTime, 0.2);
}
