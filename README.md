# Shree Express Cargo – Courier Software

Full plan and build phases: see [CLAUDE.md](CLAUDE.md).

```
backend/    Express (Node.js) API + Prisma + PostgreSQL   → port 4000
frontend/   Next.js app (browser UI)                      → port 3000
            /api/* is forwarded to the backend (next.config.mjs)
            public/models/ → future Blender (.glb) 3D models
```

Built so far:
- **Public website** (`/`): home page, Track Shipment box, Login button. Tracking page `/track/<docket>` (no login). Installable as an app (PWA).
- **Login** (`/login`): first choose **Admin Login**, **Branch Login** or **Client Login**, then that type's form (login ID or email + password, or **Login with Touch** = fingerprint, added once per device in My Account → Add fingerprint). Forgot password with email OTP. A login only works on its own type's form.
- **Roles**: Admin (everything) · Branch (own branch: Cash Booking, own bookings) · Client (own data, read-only; "My Shipments" page fills up in later phases)
- **Branches** (admin): add/edit/disable branches (name, code, city, state). GST uses the booking branch's state. Main hub: Bhiwandi (moved from Ahmedabad).
- **Logins** (admin): one admin; create a Branch login (one per branch) or a Client login (creates the client too); set password, log out from all devices, block/unblock
- **Settings** (admin): volumetric formula, weight rounding (with an example) and the EDD days of the MIS report
- **Cash Booking** (admin + branch): form (automatic freight + fuel, multiple e-way bills) → save → printable docket
- **Layout**: top bar with dropdown menus (☰ opens the same menu on phones), works on desktop, tablet and mobile
- **Dashboard** (admin: all branches or one; branch: own): profit / loss for the month, revenue (before GST), expenses, bookings, parcels, clients; Profit & loss line chart (day by day, month running total, last 12 months; hover or ←/→ keys; "Show as table"); revenue by branch; Cash / To Pay / Account split; top clients; client list with branch tabs; latest bookings
- **Account Booking** (admin + branch): same as Cash Booking + searchable client at the top, Handling and ODA charges, no To Pay (goes on the client's monthly bill)
- **Clients** (admin: all; branch: own): branch tabs (All / Bhiwandi / …), search, month figures, add / edit / deactivate; click a client → full month history: every docket, charges breakdown, monthly bill for 12 months, where it sent parcels, Excel export, print
- **Booking History**: every booking by branch tab, month, type (Cash / To Pay / Account), client, status, search (docket, names, city, invoice, e-way bill); totals; Excel export
- **Revenue**: money generated per branch this month vs last month, and all branches together; head-office expenses; 12-month chart
- **Expenses**: rent, salary, fuel… per branch or head office; used for profit / loss
- **Client login** ("My Shipments"): its own dockets, monthly bill and history, read-only

Money words used everywhere: **Revenue** = charges before GST (freight + fuel + docket + handling + ODA) · **Profit** = revenue − expenses · cancelled bookings are not counted.

## ⚠️ Test logins (LOCAL TESTING ONLY)

Open http://localhost:3000/login, choose the type, then enter:

| Login type | Login ID | Password | What it is |
|---|---|---|---|
| Admin Login | `admin` (or `admin@shreeexpress.local`) | `12345678` | the one admin |
| Branch Login | `bhiwandi` (databases made before the hub moved: `ahmedabad`) | `12345678` | Bhiwandi Hub branch |
| Client Login | `demotraders` | `12345678` | client "Demo Traders" (Bhiwandi Hub) |

Created by the seed on your Mac only. A yellow banner reminds you while a password is temporary.
**Before going live:** change every password (My Account → Change password). In production
(`NODE_ENV=production`) anyone still on a temporary password is forced to change it before using the app,
and the seed creates no test logins: it creates the one admin from `ADMIN_USERNAME`, `ADMIN_EMAIL`
and `ADMIN_PASSWORD` in `backend/.env`.

## First-time setup (Mac)

```bash
brew install postgresql@16 && brew services start postgresql@16
/opt/homebrew/opt/postgresql@16/bin/createdb shree_cargo
cp backend/.env.example backend/.env    # then set DATABASE_URL
npm run setup                            # installs packages, creates tables, default settings
```

## Daily use

```bash
npm run dev      # starts backend + frontend → website http://localhost:3000, software http://localhost:3000/dashboard
npm test         # calculation tests
npm run db:studio --prefix backend   # view/edit database tables in the browser
```

## Settings (table `settings`)

| key | default | meaning |
|---|---|---|
| volumetric_divisor | 27000 | Vol. wt per box = L×W×H ÷ divisor × multiplier |
| volumetric_multiplier | 6 | |
| gst_rate | 18 | Same state → CGST rate/2 + SGST rate/2, else IGST |
| branch_state | Gujarat | Booking branch state |
| weight_round_step | 0.5 | Chargeable weight rounded UP to this step (kg). 0 = no rounding |
| fuel_percent | 10 | Fuel charge = freight × this % (Cash Booking can type another amount; locked in Account Booking) |

| freight_rate | (not set) | Freight ₹ per kg, same for every destination. Bookings cannot be saved until the admin sets it |

Freight = higher of (actual weight × rate) and (volumetric weight × rate), both rounded up first. Freight and fuel are
calculated automatically; Cash Booking can type its own rate and fuel charge, Account Booking cannot.
**E-way bills**: any number per booking (12 digits each, scanner friendly), table `booking_eway_bills`.

Admins change the weight values and the EDD days on the **Settings** screen (`/settings`); freight rate, fuel % and GST rate have no screen. Weight changes apply to new bookings only (each booking stores the values it was calculated with); EDD days count for every booking in the MIS report.

## API

All routes except `/api/auth/*`, `/api/public/*` and `/api/health` need login. `/api/users` and `/api/branches` are admin only; bookings are admin + branch (a branch sees only its own).

| Method | Path | |
|---|---|---|
| POST | /api/auth/login · /logout · /change-password | `{ loginId, password, loginAs: ADMIN/BRANCH/PARTY }` |
| POST | /api/auth/forgot-password · /reset-password | email OTP (6 digits, 10 min, 5 tries) |
| POST | /api/auth/passkey/register/options · /verify | add Touch ID / fingerprint |
| POST | /api/auth/passkey/login/options · /verify | login with Touch ID / fingerprint |
| GET | /api/auth/me · /api/auth/passkeys | |
| GET/POST/PATCH | /api/users | admin: list logins, create Branch/Client login, set password, block |
| POST | /api/users/:id/logout | admin: log a user out from all devices |
| GET/POST/PATCH | /api/branches | admin: list, add, edit, disable branches |
| GET | /api/public/track/:docket | public tracking: status history only (no names/amounts), rate-limited |
| GET/POST | /api/operations/... | outward / inward / DRS / POD (branch: only parcels that are with it) |
| GET | /api/settings | current settings (admin + branch) |
| GET | /api/settings/admin | settings + last changed time (admin) |
| PUT | /api/settings | change settings (admin) |
| GET | /api/bookings/check-docket?docket=X | `{ exists }` |
| POST | /api/bookings/cash | save a cash booking (totals recalculated on server) |
| GET | /api/bookings/:id | one booking with box dimensions |
| POST | /api/bookings/account | save an account (client) booking |
| GET | /api/bookings?month=&branchId=&partyId=&type=&status=&q=&page= | booking history + totals |
| GET/POST/PATCH | /api/parties · /api/parties/:id | clients (admin all, branch own) |
| GET | /api/parties/:id/history?month= · /api/parties/me/history | a client's month: dockets, totals, 12 months |
| GET | /api/reports/overview · /revenue · /clients ?month=&branchId= | dashboard, branch revenue, client list |
| GET/POST/DELETE | /api/expenses | expenses (admin all + head office, branch own) |

## Deploying to Vercel (live demo)

Two Vercel projects from the same GitHub repo, plus a hosted PostgreSQL (e.g. Neon, free tier):

1. **Database**: create a Postgres database (Vercel → Storage → Neon) and connect it to the backend project.
   Nothing to run in a terminal: every backend deploy runs `npm run vercel-build`
   (`backend/scripts/vercel-build.js`), which creates / updates the tables and, the first time only,
   creates the one admin from `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (no test logins in production).
2. **Backend project**: Vercel → Add New Project → this repo → Root Directory `backend` → Framework Preset **Express**
   (auto-detected; it runs `src/app.js`, which default-exports the app, as one serverless function).
   **Build Command: override → `npm run vercel-build`** (tables + first admin). Node.js 24.x (`engines` in package.json).
   Environment variables (Production + Preview): `DATABASE_URL` (added by the Neon connection; used for queries,
   pooled), `NODE_ENV=production`, `APP_ORIGIN=https://<frontend domain>`, `TRUST_PROXY=true`,
   `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (type a strong password yourself; only used to create the
   first admin, so it can be deleted afterwards), and the SMTP values when you have them.
   Migrations use `DATABASE_URL_UNPOOLED` (Neon's direct URL) when it exists, else `DATABASE_URL`.
   Check: `https://<backend domain>/api/health` → `{"ok":true,"db":"ok"}` (it queries the database).
3. **Frontend project**: Add New Project → same repo → Root Directory `frontend` (Next.js is detected).
   Environment variable: `BACKEND_URL=https://<backend domain>` (no trailing slash; read at build time, so redeploy
   the frontend after changing it). No `NEXT_PUBLIC_` variables are needed. The browser only talks to the frontend
   domain; `/api/*` is forwarded to the backend, so login cookies stay on one domain.
4. After the first frontend deploy, put its final domain in the backend's `APP_ORIGIN` and redeploy the backend
   (passkeys / Touch ID are tied to this domain).

Limits on Vercel (fine for now, matter in later phases): no always-on server, so real-time dashboards
(WebSockets, phase 7), POD image files (phase 5) and daily backups (phase 8) need the VPS or extra services.
The VPS plan below stays the long-term home.

## Deploying to the VPS (Hostinger KVM 2, Ubuntu) – outline

1. Install Node.js 22 LTS, PostgreSQL 16, nginx, and `npm i -g pm2`.
2. Create a database user and database. In `backend/.env` set `DATABASE_URL`, `NODE_ENV=production`,
   `APP_ORIGIN=https://your-domain`, `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and the Hostinger SMTP values
   (`SMTP_HOST=smtp.hostinger.com`, `SMTP_PORT=465`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`).
3. `npm run setup` but use `npm run db:deploy --prefix backend` (not `migrate dev`) on the server, then `npm run db:seed --prefix backend`.
4. `npm run build --prefix frontend`
5. `pm2 start "npm start --prefix backend" --name sec-api` and `pm2 start "npm start --prefix frontend" --name sec-web`
6. nginx: proxy your domain to `localhost:3000`, add HTTPS with certbot. **HTTPS is required** for
   Touch ID / fingerprint login and secure cookies.

Notes:
- Passkeys are tied to the domain. Ones added on `localhost` will not work on the VPS; add them again there.
- Open the app as `http://localhost:3000` locally (not `127.0.0.1` or a LAN IP), because it must match `APP_ORIGIN`.
