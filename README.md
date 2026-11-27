# CUAITS

Website and management system for the CUAITS association.

- `backend`: Express API on PostgreSQL (Neon), with Brevo email, Monime payments and Google sign-in.
- `frontend`: React (Vite) website, student area and executive area.

## Run locally

1. Copy `backend/.env.example` to `backend/.env` and fill it in.
2. In each folder run `npm install`, then `npm run dev`.

The first executive account is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD` when the server starts.
`npm run seed` in `backend` creates or resets that account.

Only email addresses ending in `central.edu.sl` are accepted. Students can register only after an
executive adds their email to the verified students list.

## Payments

Set the Monime webhook to `https://<your-domain>/api/v1/webhooks/monime`.
A payment is marked paid only after the server confirms it with Monime.

## Deploy on Render

Create a Blueprint from `render.yaml`, then enter the environment values. `APP_URL` and `CORS_ORIGIN` are preset to https://cuaits.onrender.com.
Add that address to the Google OAuth client's authorised JavaScript origins.

Uploaded files are stored in the private `uploads` bucket in Neon Object Storage (declared in
`backend/neon.ts`). Copy the `AWS_*` values into Render. They belong to the Neon branch
they were issued for. Without them, development falls back to local disk.

## Tests

`npm test` (uses a temporary database schema).
