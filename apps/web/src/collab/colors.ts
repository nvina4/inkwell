/**
 * A stable colour per user, so Alice is always the same colour in every tab
 * and on every visit. The cursor library only accepts 6-digit hex colours
 * (it appends "70" to make a see-through selection highlight), so we pick
 * from a fixed palette of hex colours that are all readable on white.
 */

const PALETTE = ['#E08A3C', '#2FA894', '#C062A0', '#86A33A', '#5A93D6', '#D2654A'] as const;

export function colorFor(userId: string): string {
  let hash = 0;
  for (const char of userId) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0; // >>> 0 keeps it a positive 32-bit int
  }
  return PALETTE[hash % PALETTE.length] ?? '#5A93D6';
}
