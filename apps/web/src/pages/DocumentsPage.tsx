import type { Role } from '@inkwell/contracts';
import { useEffect, useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Avatar } from '../components/Avatar';
import { Logo } from '../components/Logo';
import { timeAgo } from '../lib/time';
import { AvatarStack, type Person } from '../components/AvatarStack';

export interface DocumentSummary {
  id: string;
  title: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  role: Role;
  members: Person[];
}

export function DocumentsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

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
        <Logo />
        {user !== null && (
          <div className="me">
            <span className="me-name">
              <Avatar userId={user.id} name={user.displayName} />
              {user.displayName}
            </span>
            <span className="divider" aria-hidden="true" />
            <button type="button" className="link" onClick={() => void logout()}>
              Log out
            </button>
          </div>
        )}
      </header>

      <h1>Your documents</h1>

      <form className="new-doc" onSubmit={(event) => void createDocument(event)}>
        <label htmlFor="new-title" className="field-label">
          Start a new document
        </label>
        <div className="new-doc-row">
          <input
            id="new-title"
            placeholder="Give it a title"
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
        </div>
        {createError !== null && <p className="error">{createError}</p>}
      </form>

      {loadError !== null && <p className="error">{loadError}</p>}
      {documents === null && loadError === null && <p className="hint">Loading…</p>}
      {documents?.length === 0 && <p className="hint">No documents yet. Create your first one above.</p>}

      {documents !== null && documents.length > 0 && (
        <>
          <div className="list-header">
            <strong>Recent</strong>
            <span>
              {documents.length} {documents.length === 1 ? 'document' : 'documents'}
            </span>
          </div>
          <ul className="doc-list">
            {documents.map((doc) => (
              <li key={doc.id}>
                <Link to={`/doc/${doc.id}`} className="doc-link">
                  <span className="doc-main">
                    <span className="doc-icon" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                    <span className="doc-text">
                      <span className="doc-title">{doc.title}</span>
                      <span className="doc-edited">Edited {timeAgo(doc.updatedAt)}</span>
                    </span>
                  </span>
                  <span className="doc-meta">
                    <AvatarStack people={doc.members} />
                    <span className={`badge badge-${doc.role}`}>{doc.role}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
