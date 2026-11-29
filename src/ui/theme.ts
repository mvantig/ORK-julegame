// Slot colours and avatar pictures.
export const SLOT_COLOURS: Record<number, string> = { 1: 'var(--s1)', 2: 'var(--s2)', 3: 'var(--s3)', 4: 'var(--s4)' };

export const AVATAR_EMOJI: Record<string, string> = {
  reindeer: '🦌', snowman: '⛄', elf: '🧝', gingerbread: '🍪',
  penguin: '🐧', santa: '🎅', star: '⭐', tree: '🎄',
};

export const colourVar = (slot: number) => ({ ['--c' as string]: SLOT_COLOURS[slot] }) as React.CSSProperties;

/** The call must stay on ONE line: long calls get a smaller font so they fit the screen width. */
export function callStyle(text: string): { fontSize: string } {
  const chars = [...text].length;
  return { fontSize: `min(19vh, ${(92 / (chars * 0.64)).toFixed(2)}vw)` };
}
