import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { CollabEditor } from '../collab/CollabEditor';
import { useCollabProvider, type CollabStatus } from '../collab/useCollabProvider';
import type { DocumentSummary } from './DocumentsPage';

const STATUS_LABEL: Record<CollabStatus, string> = {
  connecting: 'Connecting…',
  connected: 'All changes saved',
  disconnected: 'Connection lost. Reconnecting…',
};

export function EditorPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const { provider, status, synced, role, error } = useCollabProvider(id);
  const [title, setTitle] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const { document } = await api<{ document: DocumentSummary }>('GET', `/documents/${id}`);
        if (!controller.signal.aborted) setTitle(document.title);
      } catch {
        // The collab connection reports access errors; the title just stays empty.
      }
    })();
    return () => {
      controller.abort();
    };
  }, [id]);

  // Only mount the editor once we have everything it needs.
  const ready = provider !== null && synced && role !== null && user !== null;

  return (
    <div className="page">
      <header className="topbar">
        <Link to="/">← All documents</Link>
        {error === null && <span className={`status status-${status}`}>{STATUS_LABEL[status]}</span>}
        {role !== null && <span className={`badge badge-${role}`}>{role}</span>}
      </header>

      <h1>{title ?? '…'}</h1>

      {error !== null && <p className="error">{error}</p>}
      {error === null && !ready && <p className="hint">Loading document…</p>}
      {role === 'viewer' && <p className="hint">View only. You can read along live, but not edit.</p>}
      {ready && <CollabEditor provider={provider} user={user} readOnly={role === 'viewer'} />}
    </div>
  );
}
