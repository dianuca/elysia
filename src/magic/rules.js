export const HEAL_SECONDS = 4.2; // of holding the right magic, per step

/** Next progress for a wound that `magic` is being cast on for `dt` seconds. */
export function advance(progress, need, magic, dt, seconds = HEAL_SECONDS) {
  if (progress >= need.length) return need.length;
  const step = Math.floor(progress);
  if (need[step] !== magic) return progress;
  const next = progress + dt / seconds;
  return next >= step + 1 ? step + 1 : next;
}
