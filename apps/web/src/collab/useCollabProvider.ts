import { HocuspocusProvider } from '@hocuspocus/provider';
import { type Role } from '@inkwell/contracts';
import { useEffect, useState } from 'react';
import { api } from '../api/client';

const COLLAB_URL = (import.meta.env.VITE_COLLAB_URL as string | undefined) ?? 'ws://localhost:1234';

interface TicketResponse {
  ticket: string;
  role: Role;
  expiresIn: number;
}

export type CollabStatus = 'connecting' | 'connected' | 'disconnected';

export interface CollabState {
  provider: HocuspocusProvider | null;
  status: CollabStatus;
  /** true once the first full copy of the document has arrived from the server. */
  synced: boolean;
  /** Your role on this document, taken from the latest ticket. */
  role: Role | null;
  error: string | null;
}

/**
 * Opens one live connection to the collab server for one document,
 * and closes it when the page unmounts or the document id changes.
 */
export function useCollabProvider(documentId: string): CollabState {
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const [status, setStatus] = useState<CollabStatus>('connecting');
  const [synced, setSynced] = useState(false);
  const [role, setRole] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchTicket = async (): Promise<string> => {
      const { ticket, role } = await api<TicketResponse>('POST', `/documents/${documentId}/collab-ticket`);

      setRole(role);
      return ticket;
    };

    const instance = new HocuspocusProvider({
      url: COLLAB_URL,
      name: documentId, // must equal the ticket's `doc` claim, or onAuthenticate rejects it
      token: fetchTicket, // a FUNCTION, not a string: a fresh 60 s ticket on every reconnect
      onStatus: ({ status: next }) => {
        setStatus(next);
      },
      onSynced: ({ state }) => {
        setSynced(state);
      },
      onAuthenticationFailed: ({ reason }) => {
        setError(reason.includes('404') ? 'Document not found.' : 'Could not join this document.');
      },
    });
    setProvider(instance);

    return () => {
      instance.destroy();
      setProvider(null);
      setSynced(false);
    };
  }, [documentId]);

  return { provider, status, synced, role, error };
}
