import { useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { api, ApiError } from './api/client';
import { useAuth, type User } from './auth/AuthContext';
import { LoginPage } from './pages/LoginPage';

/** Only for logged-in users; everyone else is sent to /login. */
function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="center">Loading…</p>;
  if (user === null) return <Navigate to="/login" replace />;
  return children;
}

function Home() {
  const { user, logout } = useAuth();
  const [check, setCheck] = useState<string | null>(null);

  async function callMe() {
    try {
      const { user: me } = await api<{ user: User }>('GET', '/auth/me');
      setCheck(`✅ The API says you are ${me.displayName} (${new Date().toLocaleTimeString()})`);
    } catch (err) {
      setCheck(`❌ ${err instanceof ApiError ? err.title : 'Request failed'}`);
    }
  }

  return (
    <main className="center">
      <div className="card">
        <h1>Hello, {user?.displayName}</h1>
        <p className="hint">Logged in as {user?.email}</p>
        <button type="button" onClick={() => void callMe()}>
          Call /me
        </button>
        {check !== null && <p className="hint">{check}</p>}
        <button type="button" className="secondary" onClick={() => void logout()}>
          Log out
        </button>
      </div>
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <Protected>
              <Home />
            </Protected>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
