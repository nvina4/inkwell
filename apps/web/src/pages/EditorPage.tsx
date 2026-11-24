import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { CollabEditor } from '../collab/CollabEditor';
import { useCollabProvider, type CollabStatus } from '../collab/useCollabProvider';
import { PageToggle } from '../components/PageToggle';
import { StatusDrop } from '../components/StatusDrop';
import { timeAgo } from '../lib/time';
import { usePageTheme } from '../lib/usePageTheme';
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
  const [doc, setDoc] = useState<DocumentSummary | null>(null);
  const [pageTheme, setPageTheme] = usePageTheme();

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const { document } = await api<{ document: DocumentSummary }>('GET', `/documents/${id}`);
        if (!controller.signal.aborted) setDoc(document);
      } catch {
        // The collab connection reports access errors; the title just stays empty.
      }
    })();
    return () => {
      controller.abort();
    };
  }, [id]);

  const ready = provider !== null && synced && role !== null && user !== null;

  return (
    <div className="editor-page">
      <header className="editor-bar">
        <div className="editor-bar-left">
          <Link to="/" className="bar-mark" aria-label="Inkwell home">
            <img src="/brand/mark.svg" alt="" width={36} height={36} />
          </Link>
          <Link to="/" className="back-link">
            <span aria-hidden="true">‹</span> All documents
          </Link>
          {error === null && (
            <>
              <span className="divider" aria-hidden="true" />
              <span className="status">
                <StatusDrop status={status} />
                {STATUS_LABEL[status]}
              </span>
            </>
          )}
        </div>
        <div className="editor-bar-right">
          {/* Part C: who's here */}
          {role !== null && (
            <span className={`badge badge-${role}`}>{role === 'viewer' ? 'View only' : role}</span>
          )}
          <PageToggle value={pageTheme} onChange={setPageTheme} />
        </div>
      </header>

      {error !== null ? (
        <p className="error editor-error">{error}</p>
      ) : (
        <main className={`sheet sheet-${pageTheme}`}>
          <h1 className="sheet-title">{doc?.title ?? ' '}</h1>
          <p className="sheet-meta">{doc !== null && `Edited ${timeAgo(doc.updatedAt)}`}</p>
          {ready ? (
            <CollabEditor provider={provider} user={user} readOnly={role === 'viewer'} />
          ) : (
            <p className="sheet-loading">Loading document…</p>
          )}
        </main>
      )}
    </div>
  );
}
