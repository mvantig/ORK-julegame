// Slot colours and avatar pictures.
export const SLOT_COLOURS: Record<number, string> = { 1: 'var(--s1)', 2: 'var(--s2)', 3: 'var(--s3)', 4: 'var(--s4)' };

export const AVATAR_EMOJI: Record<string, string> = {
  reindeer: '🦌', snowman: '⛄', elf: '🧝', gingerbread: '🍪',
  penguin: '🐧', santa: '🎅', star: '⭐', tree: '🎄',
};

export const colourVar = (slot: number) => ({ ['--c' as string]: SLOT_COLOURS[slot] }) as React.CSSProperties;
