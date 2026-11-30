// Is the screen wake lock really held right now? Set by App.tsx, shown by the pre-flight check.
let active = false;
export const wakeLockActive = () => active;
export const setWakeLockActive = (on: boolean) => { active = on; };
