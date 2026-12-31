# Inkwell

**A real-time collaborative editor. Write together, nothing gets lost.**

Several people edit the same document at once, each with their own live cursor, and every keystroke merges cleanly on every device, even on a slow mobile connection.

**[Try it live → inkwell.nervinemahmoud.dev](https://inkwell.nervinemahmoud.dev)**

[![CI](https://github.com/nvina4/inkwell/actions/workflows/ci.yml/badge.svg)](https://github.com/nvina4/inkwell/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Node](https://img.shields.io/badge/Node-26-339933)

<!-- Drag inkwell-demo.mp4 here in the GitHub editor: it becomes an inline video. -->

_Alice on a Mac and Bob on a phone over 5G, editing the same document live._

---

## Try it in 30 seconds

1. Open **[inkwell.nervinemahmoud.dev](https://inkwell.nervinemahmoud.dev)**.
2. Under **Or try it instantly as**, click **Alice** and open "Welcome to Inkwell".
3. In a private window, or on your phone, do the same as **Bob**.
4. Type in one window and watch it appear in the other.

| Demo account | Role on "Welcome to Inkwell" | What you can do                                |
| ------------ | ---------------------------- | ---------------------------------------------- |
| Alice        | Owner                        | Edit, with full control of the document        |
| Bob          | Editor                       | Edit                                           |
| Carol        | Viewer                       | Read only: sees every change live, cannot type |

## Features

- **Real-time co-editing** built on CRDTs (Yjs). There are no locks and no "someone else is editing" messages, and edits made at the same moment never overwrite each other.
- **Live presence**: everyone's coloured cursor and name label, avatars in the header, and "Bob and you are here".
- **Roles enforced on the server.** Owners, editors and viewers are checked by the API _and_ by the collaboration server, so a viewer's edits are rejected even if someone tampers with the client.
- **Rich text** with bold, italic, underline, headings, lists, quotes and safe links.
- **Paper and Night themes**, remembered per device.
- **Documents survive restarts.** The collaboration server saves to Postgres, and editing resumes where it left off.

## Architecture

![Inkwell architecture: the browser talks to Vercel (web app and REST API) over HTTPS and to the Railway collab server over WebSockets; both use Postgres on Neon, and the API also uses Redis on Upstash](docs/architecture.svg)

| Domain                       | Runs on | What it does                                              |
| ---------------------------- | ------- | --------------------------------------------------------- |
| `inkwell.nervinemahmoud.dev` | Vercel  | The React app, plus the REST API as a serverless function |
| `collab.nervinemahmoud.dev`  | Railway | A long-lived WebSocket server that syncs documents        |

**Why two hosts?** Serverless functions are ideal for short HTTP requests, but they can't hold a WebSocket open for an hour-long editing session. So the request/response API runs on Vercel, and the always-on collaboration server runs in a Docker container on Railway. Both sit in Europe, next to the database in Frankfurt.

### How a user joins a document

1. The browser logs in to the API and gets a **15-minute access token** (JWT) and a **rotating refresh token** in an `HttpOnly` cookie.
2. To open a document, the browser asks the API for a **collab ticket**: a JWT that is valid for 60 seconds, signed with a separate secret, and states who the user is and what their role on _this_ document is.
3. The browser opens a WebSocket to the collab server and presents the ticket. The collab server verifies it without calling the API, and connects viewers in **read-only** mode.
4. Edits flow between clients as Yjs updates. The server saves the merged state to Postgres after 2 seconds of quiet, and never waits more than 10.

## Design decisions

**CRDTs (Yjs) instead of operational transforms.** A CRDT merges concurrent edits without a central authority deciding the order, so clients can stay offline briefly and catch up with no conflicts. Yjs is mature, compact on the wire, and integrates directly with Tiptap/ProseMirror.

**Short-lived tickets instead of cookies on the WebSocket.** The collab server lives on a different subdomain and never sees the auth cookie. A signed 60-second ticket keeps it stateless: it doesn't need a database query to authenticate. The ticket uses its own secret and audience, so it can't be reused as an API token, and if it leaks it is useless almost immediately.

**Rotating refresh tokens with reuse detection.** Each refresh issues a new token and revokes the old one. Tokens are stored **hashed**. If an old token is ever presented again, which is a sign it was stolen, the whole token family is revoked and the event is written to an audit log. The cookie is `HttpOnly`, `Secure`, `SameSite=Strict`, and scoped to `/api/v1/auth`, so the browser doesn't send it anywhere else.

**Rate-limited login.** A login is allowed 5 attempts per email and IP every 15 minutes, using Redis `INCR` and `EXPIRE`. If Redis is down, the limiter **fails open**, so an outage elsewhere doesn't lock users out.

**Errors as data.** Every API error follows [RFC 9457 Problem Details](https://www.rfc-editor.org/rfc/rfc9457) and carries a request ID that appears in the logs too.

**Fail-fast configuration.** Each service validates its environment with Zod at startup. A missing or malformed variable stops the boot with a clear message, rather than failing later at request time.

**Health vs readiness.** `/healthz` reports that the process is alive. `/readyz` actually checks Postgres and both Redis connections, and reports each one's latency.

## Lessons from production

Deploying the app taught me more than building it did. These are real issues from the first deploy, and how I tracked each one down:

- **One trailing space broke every editing session.** The collab server rejected every ticket with `JWSSignatureVerificationFailed`. Its logs showed the signature check failing, which pointed to the secret: the value pasted into Railway had an extra space at the end, so the two services were signing and verifying with different secrets. I rotated the secret on both sides, and the next step is to make the config refuse secrets with surrounding whitespace at boot.
- **A library's pool detection didn't match my Redis client.** Vercel's `attachDatabasePool` keeps connection pools healthy across serverless invocations, but it only recognises certain clients and threw `Unsupported database pool type` for ioredis. I confirmed the cause by inspecting both pool objects, and now attach only the Postgres pool.
- **A health check exposed what fail-open hid.** Login worked, but `/readyz` showed both Redis connections down. With `enableOfflineQueue: false`, commands sent during a serverless cold start failed instantly instead of waiting for the connection. Because the rate limiter fails open, nothing visible broke. Enabling the offline queue fixed it, and `/readyz` paid for itself.
- **`rediss://` is not `redis://`.** Upstash requires TLS, and my config only accepted the plain scheme, so the function crashed at boot. Fail-fast config turned that into a one-line error.
- **Build tools filter environment variables.** Turborepo's strict env mode hid the `VITE_*` variables from the web build on Vercel, so I declared them explicitly in `turbo.json`.

## Tech stack

| Layer          | Choices                                                            |
| -------------- | ------------------------------------------------------------------ |
| Web            | React 19, Vite 8, React Router, Tiptap 3, Yjs, Hocuspocus provider |
| API            | Express 5, Drizzle ORM, Zod, argon2id, `jose` (JWT), ioredis, pino |
| Collaboration  | Hocuspocus 4, Yjs, y-protocols                                     |
| Data           | PostgreSQL 18 (UUIDv7 keys), Redis 8                               |
| Tooling        | pnpm workspaces, Turborepo, TypeScript (strict), ESLint, Prettier  |
| Testing and CI | Vitest, Testcontainers (real Postgres and Redis), GitHub Actions   |
| Hosting        | Vercel, Railway (Docker), Neon, Upstash                            |

## Repository layout

```
apps/
  web/        React app (Vite) and the Vercel function entry point (api/)
  api/        REST API: auth, documents, members, health
  collab/     Hocuspocus WebSocket server and its Dockerfile
packages/
  contracts/  Types and Zod schemas shared by every app (roles, tickets…)
  db/         Drizzle schema, migrations, seed script
  observability/  Structured logging
```

## Run it locally

Requirements: Node 26, pnpm 12 (Corepack or `npm i -g pnpm`), and Docker.

```bash
git clone https://github.com/nvina4/inkwell.git
cd inkwell
cp .env.example .env          # then fill in the *_SECRET values
pnpm install
pnpm infra:up                 # Postgres + 2 Redis in Docker
pnpm db:migrate
pnpm db:seed                  # creates alice, bob and carol @inkwell.local
```

Then start each service in its own terminal:

```bash
pnpm dev:api      # http://localhost:3000
pnpm dev:collab   # ws://localhost:1234
pnpm dev:web      # http://localhost:5173
```

`pnpm check` runs everything that CI runs: formatting, type checks, lint, and tests.

## Quality

Every push and pull request runs on GitHub Actions: format check, lint, typecheck, build, a check that **database migrations match the schema**, and the test suite. The API tests are integration tests that run against **real Postgres and Redis containers** (Testcontainers), not mocks.

## Roadmap

- [ ] Comments on a selection
- [ ] Version history: browse and restore earlier versions (the table is already in the schema)
- [ ] Sharing UI and a registration page
- [ ] Offline editing with `y-indexeddb`
- [ ] Code-splitting the editor bundle
- [ ] Scaling the collab server horizontally with Redis pub/sub
- [ ] Load testing

## Author

Built by **Nervine Mahmoud**: [GitHub](https://github.com/nvina4) · [nervinemahmoud.dev](https://nervinemahmoud.dev)
