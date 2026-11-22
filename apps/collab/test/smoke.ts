/* eslint-disable no-console -- a script whose job is to report to the terminal */
/**
 * Smoke test: Alice, Bob and Carol open the SAME document, through the real API and collab server.
 * Needs: Docker up, plus `pnpm dev:api` and `pnpm dev:collab` running.
 * Run:   pnpm --filter @inkwell/collab smoke
 */
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import WebSocket from 'ws';
import * as Y from 'yjs';

const API = 'http://localhost:3000/api/v1';
const COLLAB = 'ws://127.0.0.1:1234';
const PASSWORD = 'inkwell-dev-password';

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

// ── Talking to the API (like the curl commands, but in code) ───────────

async function api<T>(path: string, token?: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token !== undefined && { Authorization: `Bearer ${token}` }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function login(name: string): Promise<string> {
  const { accessToken } = await api<{ accessToken: string }>('/auth/login', undefined, {
    email: `${name}@inkwell.local`,
    password: PASSWORD,
  });
  return accessToken;
}

async function ticketFor(token: string, documentId: string): Promise<string> {
  const { ticket } = await api<{ ticket: string }>(`/documents/${documentId}/collab-ticket`, token, {});
  return ticket;
}

// ── A fake browser: connects to the collab server, keeps a local copy of the document ──

function connect(documentName: string, ticket: string) {
  const doc = new Y.Doc();
  const socket = new HocuspocusProviderWebsocket({ url: COLLAB, WebSocketPolyfill: WebSocket });
  let rejected = false;
  const provider = new HocuspocusProvider({
    websocketProvider: socket,
    name: documentName,
    token: ticket,
    document: doc,
    onAuthenticationFailed: () => {
      rejected = true;
    },
  });
  provider.attach();
  return {
    // A separate text field just for this test, so it never mixes with the editor's content.
    text: doc.getText('smoke'),
    isRejected: () => rejected,
    close: () => {
      provider.destroy();
      socket.destroy();
    },
  };
}

// ── The scenario ───────────────────────────────────────────────────────

const alice = await login('alice');
const bob = await login('bob');
const carol = await login('carol');

const { documents } = await api<{ documents: { id: string; title: string }[] }>('/documents', alice);
const doc = documents[0];
if (doc === undefined) throw new Error('Alice has no documents: run pnpm db:seed');
console.log(`Document: "${doc.title}" (${doc.id})\n`);

const a = connect(doc.id, await ticketFor(alice, doc.id));
const b = connect(doc.id, await ticketFor(bob, doc.id));
const c = connect(doc.id, await ticketFor(carol, doc.id));
// Bob's VALID ticket, used to open a DIFFERENT document: must be refused.
const x = connect('01a1d554-0000-7000-8000-000000000000', await ticketFor(bob, doc.id));
await wait(1_000);

console.log(`1. Already saved from earlier runs: "${a.text.toJSON()}"\n`);

a.text.insert(a.text.length, `[Alice ${new Date().toLocaleTimeString()}] `);
await wait(500);
console.log(`2. Alice typed a line.`);
console.log(`   Bob sees:   "${b.text.toJSON()}"`);
console.log(`   Carol sees: "${c.text.toJSON()}"\n`);

c.text.insert(0, 'CAROL WAS HERE ');
await wait(500);
const leaked = a.text.toJSON().includes('CAROL');
console.log(
  `3. Carol (viewer) tried to type → ${leaked ? '❌ HER EDIT GOT THROUGH' : '✅ ignored by the server'}\n`,
);

console.log(`4. Bob's ticket on another document → ${x.isRejected() ? '✅ rejected' : '❌ ACCEPTED'}\n`);

console.log('Waiting 3 s for the server to save…');
await wait(3_000);
for (const client of [a, b, c, x]) client.close();
console.log('Done. Restart the collab server and run this again: step 1 should show the saved text.');
process.exit(0);
