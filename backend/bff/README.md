# BFF HTTP

The BFF serves the Neon backed services on `127.0.0.1:8787` by default. It exposes `GET /api/health`, `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout`, and authenticated CRUD routes for clients, products, sell dates, bank accounts, orders, order products, payments, and transfers.

## Local setup

1. Keep the existing root `.env` with `DATABASE_URL` set to the Neon connection string. The backend loads it automatically; do not copy the connection string into the front-end environment.
2. Run `npm install --prefix backend`.
3. Run `npm --prefix backend run migrate` once.
4. Run `npm --prefix backend run dev`.
5. Start the Tauri/Vite front end. It calls `VITE_BACKEND_URL` or defaults to `http://127.0.0.1:8787`.

Authentication is temporarily disabled by default (`AUTH_REQUIRED=false`, `VITE_AUTH_REQUIRED=false`). To turn it back on, set both values to `true`, restart the BFF and Vite, then sign in with a user created through the existing `AuthService.register` API from a trusted administrative setup script. Public registration is intentionally not exposed.

Resource JSON uses the backend entity's camelCase fields. `src/lib/backend.ts` converts the legacy UI snake_case fields for migrated feature APIs.
