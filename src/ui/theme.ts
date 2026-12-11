// Slot colours and avatar pictures.
export const SLOT_COLOURS: Record<number, string> = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((s) => [s, `var(--s${s})`]));

export const AVATAR_EMOJI: Record<string, string> = {
  reindeer: '🦌', snowman: '⛄', elf: '🧝', gingerbread: '🍪',
  penguin: '🐧', santa: '🎅', star: '⭐', tree: '🎄',
};

export const colourVar = (slot: number) => ({ ['--c' as string]: SLOT_COLOURS[slot] }) as React.CSSProperties;

/** The call must stay on ONE line: long calls get a smaller font so they fit the screen width. */
// widthVw: how much of the screen width the call may use (the live screen keeps room for its corner badges).
export function callStyle(text: string, widthVw = 92, maxVh = 19): { fontSize: string } {
  const chars = [...text].length;
  return { fontSize: `min(${maxVh}vh, ${(widthVw / (chars * 0.64)).toFixed(2)}vw)` };
}
