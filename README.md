# AutoAssist

AutoAssist is a React, Express, and PostgreSQL application for automotive service operations. Drivers book services and manage vehicles, technicians work assigned jobs and request parts, and administrators coordinate appointments, inventory, staff, and reporting.

## Start locally

Requires Node.js 20.19+ (20.x) or 22.12+, npm, and PostgreSQL 12+.

1. Create an empty PostgreSQL database named `autoassist_db` in `psql` or pgAdmin:

   ```sql
   CREATE DATABASE autoassist_db;
   ```

2. Copy `.env.example` to `backend/.env`. Set `DB_USER`, `DB_PASSWORD`, and `JWT_SECRET` for your environment. To generate a secret locally:

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. Install dependencies, initialize the schema and start the app from the project root:

   ```sh
   npm ci
   npm run migrate
   npm run seed
   npm run dev
   ```

`npm run seed` is optional and intended for a local sample database. It preserves existing accounts. To provision a real administrator, supply `ADMIN_EMAIL` and `ADMIN_PASSWORD` through your environment or secret manager and run `npm run create-admin` after migrating. `ADMIN_NAME` is optional.

Open **[http://localhost:3001](http://localhost:3001)**. The browser calls `/api` on the frontend origin; Vite proxies it to `127.0.0.1:5001`. Use `PORT` in `backend/.env` to move the API and `VITE_PORT` in `frontend/.env` to move the UI. The root `dev` command keeps the proxy in sync with `PORT`. On Windows, `START.bat` runs the same command.

### Local sample accounts

| Role | Email | Password |
| --- | --- | --- |
| Administrator | `admin@autoassist.com` | `admin123` |
| Mechanic | `mike@autoassist.com` | `mechanic123` |
| Customer | `john@example.com` | `customer123` |

## Verify

```sh
npm run build
npm audit
npm run test:smoke
```

The smoke check expects the sample accounts and defaults to `http://localhost:3001/api`. Set `SMOKE_URL` to check another instance. For a **disposable seeded database**, set `SMOKE_WRITE=1` to also verify registration, vehicle ownership, booking, mechanic assignment, cancellation review, parts progression, concurrent inventory adjustments, password changes and session revocation.

## Deploy

Use a dedicated PostgreSQL database and a strong `JWT_SECRET`. Set `NODE_ENV=production`, apply `npm run migrate`, run `npm run build`, then `npm start`. Express serves the built site and API together; React routes support direct navigation. Set `HOST=0.0.0.0` only if the deployment environment requires an all-interface bind, and put the app behind HTTPS. The default bind is loopback. For a split frontend/API deployment, set `VITE_API_URL` at build time and allow the frontend origin through `FRONTEND_URL` on the API.

The application records mechanic changes and cancellations in the customer workspace. It does not require an email or SMS service.
