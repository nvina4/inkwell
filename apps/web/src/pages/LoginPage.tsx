import { useState, type SubmitEvent } from 'react';
import { Navigate } from 'react-router';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Logo } from '../components/Logo';

/** Seed accounts for the public demo. The password comes from the build (VITE_DEMO_PASSWORD), never hard-coded. */
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD as string | undefined;
const DEMO_ACCOUNTS = [
  { email: 'alice@inkwell.local', name: 'Alice', hint: 'owner' },
  { email: 'bob@inkwell.local', name: 'Bob', hint: 'can write' },
  { email: 'carol@inkwell.local', name: 'Carol', hint: 'read only' },
] as const;

export function LoginPage() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Already logged in? Go to the home page.
  if (user !== null) return <Navigate to="/" replace />;

  async function signInAs(demoEmail: string) {
    if (DEMO_PASSWORD === undefined) return;
    setBusy(true);
    setError(null);

    try {
      await login(demoEmail, DEMO_PASSWORD);
    } catch (err) {
      setError(err instanceof ApiError ? err.title : 'Something went wrong. Is the API running?');
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); // stop the browser's default full-page form submit
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (err) {
      // The API's Problem Details title, e.g. "Invalid email or password"
      setError(err instanceof ApiError ? err.title : 'Something went wrong. Is the API running?');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center">
      <form className="card" onSubmit={(event) => void onSubmit(event)}>
        <header className="brand-header">
          <Logo size="lg" />
          <p className="tagline">Write together. Nothing gets lost.</p>
        </header>
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
            required
            autoComplete="username"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
            }}
            required
            autoComplete="current-password"
          />
        </label>
        {error !== null && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        {DEMO_PASSWORD !== undefined && (
          <div className="demo">
            <p className="demo-title">Or try it instantly as</p>
            <div className="demo-buttons">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  className="demo-button"
                  disabled={busy}
                  onClick={() => void signInAs(account.email)}
                >
                  <span className="demo-name">{account.name}</span>
                  <span className="demo-role">{account.hint}</span>
                </button>
              ))}
            </div>
            <p className="hint">Tip: open a second window as someone else to see live collaboration.</p>
          </div>
        )}
      </form>
    </main>
  );
}
