import type { HocuspocusProvider } from '@hocuspocus/provider';
import { useEffect, useState } from 'react';
import type { Person } from '../components/AvatarStack';
import { othersHere } from '../lib/presence';

export function usePresence(provider: HocuspocusProvider | null, myId: string | undefined): Person[] {
  const [people, setPeople] = useState<Person[]>([]);

  useEffect(() => {
    const awareness = provider?.awareness ?? null;
    if (awareness === null || myId === undefined) return;

    const update = () => {
      setPeople(othersHere(awareness.getStates(), myId));
    };
    update();
    awareness.on('change', update); // someone joined, left, or changed their name/colour
    return () => {
      awareness.off('change', update);
      setPeople([]);
    };
  }, [provider, myId]);

  return people;
}
