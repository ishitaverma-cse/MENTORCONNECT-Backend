# MENTORCONNECT — Backend

The backend for **MENTORCONNECT**, a real-time, one-on-one mentorship platform connecting mentors and students. It provides authenticated session-management APIs, role-based authorization, collaborative workspace synchronization, persistent chat, and WebRTC signaling through Socket.IO.

**Live frontend:** https://mentorconnect-two.vercel.app/  
**Live backend:** https://mentorconnect-bpnk.onrender.com  
**Frontend repository:** https://github.com/ishitaverma-cse/MENTORCONNECT-Frontend

---

## Features

- **Supabase authentication verification:** Validates Supabase access tokens for REST requests and Socket.IO connections.
- **Role-based authorization:** Restricts mentor-only and student-only session actions.
- **Session management:** Create, join, start, end, and retrieve a user's mentorship sessions.
- **User-scoped database access:** Creates Supabase clients using the authenticated user's JWT so database operations are subject to Row Level Security (RLS).
- **Collaborative workspace:** Authorizes session participants and active sessions before allowing workspace access.
- **Persistent workspace state:** Saves and broadcasts code and selected programming language.
- **Real-time chat:** Loads recent chat history and persists new session messages.
- **WebRTC signaling:** Coordinates one-to-one video calls using Socket.IO events for call requests, acceptance, decline, offer/answer exchange, ICE candidates, ending, and leaving.
- **Health checks:** Provides a basic service health endpoint and a Supabase connectivity test endpoint.

## Technology stack

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Express 5 | REST API |
| Supabase | Authentication and PostgreSQL database access |
| PostgreSQL | Persistent application data through Supabase |
| Socket.IO | Real-time communication and WebRTC signaling |
| CORS | Restricts browser origins allowed to access the service |
| dotenv | Local environment variable loading |

## Getting started

### Prerequisites

- Node.js and npm
- A Supabase project
- The MENTORCONNECT database schema, policies, and database functions configured in Supabase

### 1. Clone the repository

```bash
git clone https://github.com/ishitaverma-cse/MENTORCONNECT-Backend.git
cd MENTORCONNECT-Backend
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file in the project root:

```env
PORT=5000
NODE_ENV=development
FRONTEND_URL=http://localhost:5173

SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

Use the Supabase publishable/anon key expected by this project. Do not use or expose a service-role key in the frontend. Keep `.env` out of version control.

For local development, run the frontend at the origin configured in `FRONTEND_URL`. For production, set `FRONTEND_URL` to the exact deployed frontend origin, for example:

```env
FRONTEND_URL=https://mentorconnect-two.vercel.app
```

The hosting platform supplies `PORT` in production; the server listens on `process.env.PORT` and falls back to `5000` locally.

### 4. Start the backend

Development mode (with automatic restart):

```bash
npm run dev
```

Production-style local start:

```bash
npm start
```

The server will listen on the configured port. Locally, the default URL is `http://localhost:5000`.

## Available scripts

| Command | Description |
|---|---|
| `npm start` | Start the Express and Socket.IO server |
| `npm run dev` | Start the server with Nodemon |

## REST API

All session endpoints are mounted under `/api/sessions`. Except for the health-check endpoints, requests require a valid Supabase access token in the `Authorization` header:

```http
Authorization: Bearer YOUR_SUPABASE_ACCESS_TOKEN
```

### Endpoints

| Method | Endpoint | Allowed role | Description |
|---|---|---|---|
| `GET` | `/` | Public | Backend health check |
| `GET` | `/api/test-supabase` | Public diagnostic endpoint | Checks connectivity to Supabase |
| `POST` | `/api/sessions` | Mentor | Create a mentorship session |
| `POST` | `/api/sessions/join` | Student | Join a session using its session code |
| `POST` | `/api/sessions/start` | Mentor | Start a mentorship session |
| `POST` | `/api/sessions/end` | Mentor | End a mentorship session |
| `GET` | `/api/sessions/my` | Mentor or Student | Retrieve sessions belonging to the authenticated user |

### Request examples

Create a session:

```http
POST /api/sessions
Content-Type: application/json
Authorization: Bearer YOUR_ACCESS_TOKEN
```

```json
{
  "title": "Full Stack Development — React & Node.js",
  "description": "A one-on-one session covering React components, Node.js APIs, and debugging.",
  "durationMinutes": 60
}
```

Join a session:

```http
POST /api/sessions/join
Content-Type: application/json
Authorization: Bearer YOUR_ACCESS_TOKEN
```

```json
{
  "sessionCode": "YOUR12CHARCODE"
}
```

Start or end a session:

```json
{
  "sessionId": "YOUR-SESSION-UUID"
}
```

The `start` and `end` payloads are sent to `/api/sessions/start` and `/api/sessions/end`, respectively.

## Socket.IO events

Socket.IO connections must provide a Supabase access token in the handshake authentication payload:

```javascript
const socket = io(BACKEND_URL, {
  auth: {
    accessToken: supabaseAccessToken,
  },
})
```

The server verifies the token before accepting the connection.

### Workspace and collaboration

| Event | Direction | Purpose |
|---|---|---|
| `workspace:join` | Client → Server | Validate participant and active session, join the workspace room, and load saved workspace state and chat history |
| `workspace:state` | Server → Client | Deliver the saved code and language |
| `workspace:code-change` | Client → Server | Save and broadcast code changes |
| `workspace:code-update` | Server → Client | Deliver another participant's code update |
| `workspace:language-change` | Client → Server | Save and broadcast the selected language |
| `workspace:language-update` | Server → Client | Deliver another participant's language change |
| `workspace:leave` | Client → Server | Leave the current workspace room |

### Chat

| Event | Direction | Purpose |
|---|---|---|
| `chat:history` | Server → Client | Deliver the latest stored messages when joining a workspace |
| `chat:send` | Client → Server | Submit a message for the current workspace |
| `chat:message` | Server → Client | Deliver a newly persisted message to workspace participants |

The server loads up to the latest 100 messages when a participant joins a workspace.

### WebRTC signaling

| Event | Direction | Purpose |
|---|---|---|
| `call:request` | Client → Server | Request a video call with the other session participant |
| `call:incoming` | Server → Client | Notify the recipient of an incoming call |
| `call:accept` | Client → Server | Accept an incoming call |
| `call:accepted` | Server → Client | Notify the caller that the call was accepted |
| `call:decline` | Client → Server | Decline an incoming call |
| `call:declined` | Server → Client | Notify the caller that the request was declined |
| `call:offer` | Client → Server | Relay a WebRTC session description offer |
| `call:offer` | Server → Client | Deliver the offer to the other participant |
| `call:answer` | Client → Server | Relay a WebRTC session description answer |
| `call:answer` | Server → Client | Deliver the answer to the other participant |
| `call:ice-candidate` | Client → Server | Relay an ICE candidate |
| `call:ice-candidate` | Server → Client | Deliver an ICE candidate to the other participant |
| `call:end` | Client → Server | End the call |
| `call:ended` | Server → Client | Notify the other participant that the call ended |
| `call:leave` | Client → Server | Leave the current call |
| `call:left` | Server → Client | Notify the other participant that someone left |

The backend handles signaling only. The browser clients establish the peer-to-peer media connection using WebRTC. The frontend configures a Google STUN server for ICE discovery.

## Database expectations

The backend uses Supabase PostgreSQL. Its code accesses these tables:

- `profiles` — stores the user's role and profile information.
- `sessions` — stores mentor/student session relationships, session codes, details, scheduling, duration, and status.
- `workspace_state` — stores each session's shared code and selected language.
- `messages` — stores chat messages associated with a session.

The backend also calls these PostgreSQL RPC functions:

- `join_session`
- `start_session`
- `end_session`

The database schema, RPC function definitions, and Row Level Security policies must be configured in the Supabase project. They are not included as migration files in this repository snapshot.

## Deployment

The backend is deployed as a **Render Web Service**.

Typical Render settings:

| Setting | Value |
|---|---|
| Runtime | Node |
| Build command | `npm install` |
| Start command | `npm start` |
| Root directory | Repository root |

Configure these environment variables in Render:

| Variable | Description |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Supabase publishable/anon key used by this backend |
| `FRONTEND_URL` | Exact deployed frontend origin |
| `NODE_ENV` | `production` |

Render supplies the `PORT` environment variable automatically.

### Live endpoints

- Backend health check: https://mentorconnect-bpnk.onrender.com/
- Supabase connectivity check: https://mentorconnect-bpnk.onrender.com/api/test-supabase
- Frontend application: https://mentorconnect-two.vercel.app/

## Project structure

```text
MENTORCONNECT-Backend/
├── config/
│   └── supabase.js
├── controllers/
│   └── sessionController.js
├── middleware/
│   └── authMiddleware.js
├── routes/
│   └── sessionRoutes.js
├── server.js
├── package.json
└── .gitignore
```

## Related repository

- [MENTORCONNECT Frontend](https://github.com/ishitaverma-cse/MENTORCONNECT-Frontend)

## License

No license has been specified for this repository yet.
