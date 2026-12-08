/**
 * Books are shelved in a fresh order every time a shelf is opened, so the
 * shelf never reads as a fixed list. The shuffle happens once per mount:
 * typing in the search box or switching a filter must not re-deal the cards,
 * or they would jump around under the child's finger.
 */
export function shuffle<T>(
  list: readonly T[],
  random: () => number = Math.random,
): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
