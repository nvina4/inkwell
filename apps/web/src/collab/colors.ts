/**
 * A stable colour per user, so Alice is always the same colour in every tab
 * and on every visit. The cursor library only accepts 6-digit hex colours
 * (it appends "70" to make a see-through selection highlight), so we pick
 * from a fixed palette of hex colours that are all readable on white.
 */
const PALETTE = [
  '#d6336c',
  '#7048e8',
  '#1c7ed6',
  '#0c8599',
  '#2f9e44',
  '#e8590c',
  '#ae3ec9',
  '#c2255c',
] as const;

export function colorFor(userId: string): string {
  let hash = 0;
  for (const char of userId) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0; // >>> 0 keeps it a positive 32-bit int
  }
  return PALETTE[hash % PALETTE.length] ?? '#1c7ed6';
}
