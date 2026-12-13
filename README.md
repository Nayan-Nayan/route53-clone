# AWS Route 53 Clone

A functional clone of the AWS Route 53 console focused on Hosted Zone and DNS Record management, with persistent storage. It recreates the Route 53 user experience; it does not perform real DNS.

- **Frontend:** Next.js 14 (App Router) + TypeScript, plain CSS
- **Backend:** FastAPI (Python)
- **Database:** SQLite

## Demo login

`admin` / `admin123`

## Setup

### 1. Backend
```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
The SQLite file `route53.db` is created automatically on first start, and the demo user is seeded. Interactive API docs: http://localhost:8000/docs

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:3000. The backend URL is set in `frontend/.env.local` (`NEXT_PUBLIC_API_URL`, default `http://localhost:8000`).

## Features

- Mocked authentication: login, logout, session persistence (token stored in SQLite and in the browser's localStorage)
- Hosted zones: view, search, create, edit (description), delete, pagination
- DNS records: view, search, filter by type, create, edit, delete, pagination
- Supported types: A, AAAA, CNAME, TXT, MX, NS, PTR, SRV, CAA (SOA is created by default)
- Route 53 style UI: top bar, side navigation, tables, forms, modals, success/error notifications
- Placeholder "Coming soon" pages: Dashboard, Health checks, Traffic policies, Resolver, Profiles

## Architecture

```
Browser (Next.js)  --- JSON over HTTP, Bearer token --->  FastAPI  --->  SQLite (route53.db)
```

- `frontend/app/login` is the public sign-in page. Everything under `frontend/app/(console)` is wrapped by `components/Shell.tsx`, which draws the top bar and sidebar and redirects to `/login` when there is no valid session.
- `frontend/lib/api.ts` is a small fetch wrapper that attaches the token and handles 401s and error messages.
- `backend/main.py` holds the whole API: auth, zones, records. Each request gets its own SQLite connection through a FastAPI dependency. Protected routes depend on `current_user`, which validates the bearer token against the `sessions` table.
- Creating a hosted zone also inserts default NS and SOA records, like real Route 53. Deleting a zone cascades to its records.

## Database schema

```sql
users(id PK, username UNIQUE, password)
sessions(token PK, username, created_at)
hosted_zones(id PK, name UNIQUE, type, comment, created_at)
records(id PK, zone_id FK -> hosted_zones.id ON DELETE CASCADE,
        name, type, value, ttl, routing_policy, created_at,
        UNIQUE(zone_id, name, type))
```

`type` on hosted zones is `Public` or `Private`. Multiple values for one record are stored newline-separated in `records.value`.

## API overview

All routes except login require `Authorization: Bearer <token>`.

| Method | Path | Description |
|---|---|---|
| POST | `/api/auth/login` | Log in, returns a token |
| POST | `/api/auth/logout` | End the session |
| GET | `/api/auth/me` | Current user |
| GET | `/api/zones?search=` | List hosted zones (with record counts) |
| POST | `/api/zones` | Create a hosted zone |
| GET | `/api/zones/{id}` | Get one hosted zone |
| PUT | `/api/zones/{id}` | Update the description |
| DELETE | `/api/zones/{id}` | Delete a zone and its records |
| GET | `/api/zones/{id}/records?search=&type=&page=&page_size=` | List records (paginated) |
| POST | `/api/zones/{id}/records` | Create a record |
| PUT | `/api/zones/{id}/records/{record_id}` | Update a record |
| DELETE | `/api/zones/{id}/records/{record_id}` | Delete a record |

## Deployment

- Backend: deploy `backend/` to Render or Railway with start command `uvicorn main:app --host 0.0.0.0 --port $PORT`. Note that free tiers may reset the SQLite file on restart.
- Frontend: deploy `frontend/` to Vercel and set `NEXT_PUBLIC_API_URL` to the deployed backend URL.

## Known limitations

Passwords are stored in plain text and sessions never expire. This is acceptable for a mocked login but not for production.
