// Music lives behind this interface. Milestone 1 uses Level 0 (no integration): the coach
// plays the ORK playlist in the Spotify app. Spotify Connect control arrives in milestone 5.
export interface MusicController {
  play(): void;
  pause(): void;
  duck(level: 'normal' | 'duck' | 'loud'): void;
  restore(): void;
}

export class NoMusicController implements MusicController {
  play() {}
  pause() {}
  duck() {}
  restore() {}
}
