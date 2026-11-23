import type { Role } from '@inkwell/contracts';
import { useEffect, useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export interface DocumentSummary {
  id: string;
  title: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  role: Role;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function DocumentsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  // null = still loading
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Load the list once, when the page opens.
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await api<{ documents: DocumentSummary[] }>('GET', '/documents');
        if (!controller.signal.aborted) setDocuments(res.documents);
      } catch (err) {
        if (!controller.signal.aborted) {
          setLoadError(err instanceof ApiError ? err.title : 'Could not load your documents.');
        }
      }
    })();
    return () => {
      controller.abort();
    };
  }, []);

  async function createDocument(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const { document } = await api<{ document: DocumentSummary }>('POST', '/documents', {
        title: newTitle,
      });
      await navigate(`/doc/${document.id}`);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.title : 'Could not create the document.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <strong>Inkwell</strong>
        <span className="hint">{user?.displayName}</span>
        <button type="button" className="secondary" onClick={() => void logout()}>
          Log out
        </button>
      </header>

      <h1>Your documents</h1>

      <form className="new-doc" onSubmit={(event) => void createDocument(event)}>
        <input
          placeholder="Title of a new document"
          value={newTitle}
          maxLength={200}
          onChange={(e) => {
            setNewTitle(e.target.value);
          }}
          required
        />
        <button type="submit" disabled={creating}>
          {creating ? 'Creating…' : 'New document'}
        </button>
      </form>
      {createError !== null && <p className="error">{createError}</p>}

      {loadError !== null && <p className="error">{loadError}</p>}
      {documents === null && loadError === null && <p className="hint">Loading…</p>}
      {documents?.length === 0 && <p className="hint">No documents yet. Create your first one above.</p>}

      <ul className="doc-list">
        {documents?.map((doc) => (
          <li key={doc.id}>
            <Link to={`/doc/${doc.id}`} className="doc-link">
              <span className="doc-title">{doc.title}</span>
              <span className="hint">Edited {formatDate(doc.updatedAt)}</span>
            </Link>
            <span className={`badge badge-${doc.role}`}>{doc.role}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
