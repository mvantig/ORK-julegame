// Measured pauses in the two shipped Opus packs, in seconds. Play a complete
// phrase, leaving the full rule on screen. Shorter recordings play in full.
const pauses: Record<string, [number, number]> = {
  '417': [4.72, 4.34], '418': [0.94, 0.87], '419': [2.66, 2.55],
  '420': [4.86, 4.58], '421': [4.05, 3.99], '422': [2.33, 2.13],
  '423': [5.49, 5.04], '424': [2.35, 2.05], '425': [6.03, 5.76],
  '426': [4.26, 3.74], '427': [2.64, 2.6], '428': [5.14, 4.86],
  '429': [2.99, 3.02], '430': [5.46, 5.38], '431': [3.51, 3.37],
  '432': [4.68, 4.59], '433': [3.51, 3.42], '434': [3.98, 4.02],
  '435': [4.69, 4.34], '436': [4.92, 4.68],
};
export function clipSeconds(pack: string, file: string, duration: number) {
  const pair = pauses[file.split('.')[0]];
  return pair ? Math.min(duration, pair[pack === 'santa' ? 0 : 1]) : duration;
}
