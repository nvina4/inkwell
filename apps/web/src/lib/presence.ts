import type { Person } from '../components/AvatarStack';

/** Pull { id, displayName } out of one awareness state, or null if it doesn't look right. */
function readUser(state: unknown): Person | null {
  if (typeof state !== 'object' || state === null) return null;
  const user = (state as { user?: unknown }).user;
  if (typeof user !== 'object' || user === null) return null;
  const { id, name } = user as { id?: unknown; name?: unknown };
  return typeof id === 'string' && typeof name === 'string' ? { id, displayName: name } : null;
}

export function othersHere(states: Map<number, unknown>, myId: string): Person[] {
  const byId = new Map<string, Person>();
  for (const state of states.values()) {
    const person = readUser(state);
    if (person === null || person.id === myId) continue;
    byId.set(person.id, person);
  }

  return [...byId.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export function hereText(others: Person[]): string {
  const names = others.map((p) => p.displayName);
  if (names.length === 0) return '';
  if (names.length === 1) return `${names[0] ?? ''} and you are here`;
  if (names.length === 2) return `${names[0] ?? ''}, ${names[1] ?? ''} and you are here`;
  return `${names[0] ?? ''}, ${names[1] ?? ''} and ${names.length - 2} others are here with you`;
}
