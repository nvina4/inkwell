import { useState, type SubmitEvent } from 'react';
import { Navigate } from 'react-router';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Logo } from '../components/Logo';

export function LoginPage() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState('alice@inkwell.local');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Already logged in? Go to the home page.
  if (user !== null) return <Navigate to="/" replace />;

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
        <p className="hint">Demo: alice@, bob@ or carol@inkwell.local · inkwell-dev-password</p>
      </form>
    </main>
  );
}
