# Shree Express Cargo – courier software (single source of truth)

Company: **Shree Express Cargo**. Main hub branch: **Bhiwandi (Mumbai), Maharashtra** (moved from Ahmedabad in Dec 2026; old tracking events keep their place, the pre-rendered truck still says AHMEDABAD until it is rendered again).
Stack (keep): Next.js App Router, plain JS (`frontend/`) · Node.js + Express 5, ESM (`backend/`) · PostgreSQL + Prisma 6.
Hosting later: Hostinger KVM 2 VPS (PM2, nginx, HTTPS). Live demo now on Vercel (two projects: `backend/` with the Express preset, entry `src/app.js` default export, build command `npm run vercel-build`; `frontend/`; Neon Postgres in ap-southeast-1; backend pinned to region `sin1` by `backend/vercel.json` so it sits next to the DB — keep them together; Node 24.x) — steps in README. Keep `frontend/public/models/` ready for Blender/Three.js 3D, but do NOT add live 3D (Three.js) yet. The home hero plays a pre-rendered Blender loop video (`frontend/public/hero/loading.mp4`, `loading-sm.mp4` for phones, `loading-poster.jpg`): static scene `design/hero-scene/build_scene.py` (truck with profiled cab), animated crew `animate_scene.py` (realistic MakeHuman workers from `humans.py` — needs the Blender extension MPFB + CC0 MakeHuman asset packs listed there; IK arms/legs, planted feet; 4 s seamless loop, motion blur), encoded by `encode_video.py` (Blender's own encoder). Asset sources are listed in build_scene.py. Above Contact, the "On the road" scroll story (`frontend/components/site/RoadStory.js`) scrubs 240 pre-rendered frames on a canvas (`frontend/public/road/lg|sm/r_NNN.webp`; keep it smooth: ~1.8 m of travel per frame, keyframed motion blur, the frame on screen glides after the scroll and cross-fades into the next, frames decoded ahead off the main thread; bump `VERSION` in RoadStory.js when frames change — they are cached for a year): our truck drives Jamnagar → Rajkot → Ahmedabad → Vadodara → Surat, then "ALL OVER INDIA DELIVERY" rises from the road; frames from `design/hero-scene/road_scene.py` (reuses the truck from build_scene.py, doors shut), converted by `frames_to_webp.py`; city frame numbers in RoadStory.js must match road_scene.py's timing (it prints them as `TIMING …`).

## How to work
- Build in phases (bottom of this file), one at a time. After each phase explain in simple Hinglish how to run and test it.
- Make smart decisions yourself; ask the user only for decisions that are hard to undo.
- Clean, fast, professional design; works on desktop and mobile; installable as a PWA (`app/manifest.js` + icons).
- Do NOT build: e-way bill portal integration (only store numbers), WhatsApp notifications, live 3D models (pre-rendered Blender images are fine).

## Code conventions
- Backend modules: `backend/src/modules/<name>/` (routes, service, validation); register in `backend/src/app.js`.
- Schema `backend/prisma/schema.prisma`; migrations via `npm run db:migrate --prefix backend`.
- `backend/src/lib/calc.js` and `frontend/lib/calc.js` must stay identical (a test checks). The server always recalculates totals.
- State names exist in `frontend/lib/india-locations.js` and `backend/src/lib/india-states.js`; a test keeps them in sync.
- Company name/hub/contact details: `backend/src/lib/company.js` and `frontend/lib/company.js`.
- Admin-changeable values live in the `settings` table, never hard-coded.
- Money words: Revenue = `total_charge` (before GST); Profit = revenue − `expenses`; cancelled bookings never counted. Reports SQL lives in `backend/src/modules/reports/reports.service.js`; branch scope via `scopeBranchId()` in `backend/src/lib/period.js` (branch login = own branch only).
- Logo: `frontend/public/brand/logo.svg` (emblem + name + "All India Air Cargo Service") and `emblem.svg`, real vectors from the owner's CorelDRAW file, text as outlines; shown by `components/Logo.js` (dark background = white plate). App icons: `lib/brand-icon.js` (same emblem). Colours red `#e30016`, navy `#102a83`. The pre-rendered videos/frames still have the old mark.
- Public website look: styles in `frontend/app/(public)/site.css`, all scoped under `.sx` (never touches the logged-in app). Palette: orange `#ff3401`, ink `#121213`, off-white `#f1efed`; font Zalando Sans (as on designbybrandin.com) via `next/font`. Hero: Blender loop video tinted orange (grayscale + multiply; paused for reduced motion/off-screen), centred heavy name, Track box in the bottom row. Small text on orange is always ink (white only for very large type). First-visit loader once per session (`sx-loaded`); header has Track popover + Login; hero has the Track box.
- Cash Booking: rate (₹/kg) and fuel charge (₹) can be typed over by any admin/branch login (`customRate`, `customFuel`; empty = automatic from Settings; typed fuel is saved with fuel % 0). Account Booking keeps both automatic; the server ignores typed ones there.
- Account Booking (not Cash) shows the booking history under the Save button (`frontend/components/BookingPanel.js`: one search box for docket number or party name (client or cash sender), Filter button = From/To dates only; clicking a party name shows exactly that party's bookings). It sits inside the form, so Enter there must never save the booking.
- MIS Report (`/mis-report`, menu between Bookings and Clients; admin + branch): `backend/src/modules/mis/`; search, From/To filter, Excel (.xlsx via `write-excel-file`), `/mis-report/email` (one party's report to typed addresses + CC; or many party emails, each client gets only its own report). EDD is worked out from the Settings days whenever it is shown (`edd.js`, never saved), so a change counts for old bookings too, ADD = date of the DELIVERED event. Status words live in `frontend/lib/tracking.js` and `mis.service.js` (a test keeps them in sync): OUTWARD = In Transit, INWARD = Reached at Godown, DRS made = Out for Delivery, POD uploaded = Delivered (set by the Operations screens).
- Operations (`backend/src/modules/operations/`, menu Operations; admin picks "Working as" branch): `/outward` (manifest to another branch) → `/inward` (each scan receives one parcel; missing / extra shown) → `/drs` (delivery run sheet) → `/pod` (POD photo = DELIVERED, or failed with a fixed reason, never free text because it is public). `bookings.current_branch_id` = who has the parcel (empty = booking branch); only that branch can move it on, so a branch also sees limited details of other branches' dockets that are with it. A DRS can be deleted (admin, or the branch that made it): parcels still out on it return to their earlier status, delivered ones stay. A POD can be deleted (admin, or the branch that has the parcel): the docket goes back to Out for delivery, or to the godown when its DRS is deleted (a parcel is never out for delivery without a DRS). Status changes use guarded `updateMany` so two counters cannot move one docket twice. POD photos are made small in the browser (`frontend/lib/photo.js`) and stored in table `pods`.
- ACB = Account Client Bill (`/acb`, menu Bill → ACB, between MIS Report and Clients & money; admin + branch): client list → Generate Bill → From/To dates → previews of 10 formats (`frontend/components/BillDoc.js`, `bills.css`) → Done → print. Every format shows freight, fuel, docket, handling and ODA charge per docket (Summary: totals) and has signature places for the client (left) and us (right). `backend/src/modules/acb/` adds up the client's account bookings (not cancelled); nothing is saved, the bill number comes from client + dates (a running GST serial number and saved bills come with phase 6). Our address, GSTIN and the fixed SAC code (996511, above the bank details) on the bill: `BILL_FROM` in `frontend/lib/company.js`. Our bank details: admin edits them in My Account (`bank.service.js`, settings table), printed on every bill; the GitHub repo is public, so never put the account number in a file. Stamp + signature: one picture, also only in the settings table (`stamp.service.js`, admin adds it in My Account), never in a file of the repo; it is put between "For Shree Express Cargo" and "Authorised signatory" when the "Add stamp & signature" checkbox next to Done is ticked (`&stamp=1`).
- Settings screen shows only Weight and EDD. Freight rate, fuel % and GST rate have no screen any more (user's wish: rates are per client); their saved values in `settings` still work as the general ones (cash prefill, fuel % of clients without a fixed one, GST 18%).
- Client rates (`/rates`, menu Clients & money → Rates; admin changes, branch only sees its own clients): table `client_rates`, `backend/src/modules/rates/`. ₹/kg per client and destination; Account Booking takes city → whole state → "All other destinations" → general `freight_rate` of Settings (`findClientRate` in calc.js, both copies); no client rate = the Account Booking form (admin or branch) asks the rate once, the server saves it as the client's city rate in the same transaction and it is locked from then on; left empty = general rate, or not booked when there is none. Same page: fixed fuel (% of freight or ₹ per docket) and docket charge per client, the same for every destination (`parties.fuel_percent/fuel_amount/docket_charge`, `applyClientTerms` in calc.js): when set they are locked on the Account Booking form and forced by the server; empty = fuel % of Settings, docket typed by hand. A changed rate is only for new bookings. Cash Booking does not use them.
- Ledger (`/ledger`, menu Bill; admin + branch = own clients): `backend/src/modules/ledger/`. Debit = the client's account bookings (with GST, not cancelled; shown as one bill per month with the ACB number, or per docket), worked out live; credit = payments. Only typed lines are saved (table `ledger_entries`: PAYMENT, TDS, DISCOUNT = credit; OLD_BALANCE, CHARGE = debit; amount always positive). Admin + branch add and edit lines (`edited_by_id` keeps who), only the admin deletes them. TDS always needs a reason (a TDS line, or TDS typed with a payment = two lines saved together); a payment can be written against a bill (`bill_number`, chosen from the monthly bills with what is left, or typed). Dr = client has to pay, Cr = advance. Payments are not revenue (reports never use them).
- GSTR-1 Return Register (`/gstr1`, menu Bill; admin + branch = own branch): `backend/src/modules/gstr1/`, From/To dates, Excel with one sheet per part. B2B = clients with a GST number (one line per client bill, same number as ACB for the same dates; place of supply = state of the GST number), B2C Large (no GST number, IGST, document above ₹1,00,000), B2C Others by state, SAC summary; cancelled never counted. Only a register for the CA: it does not file anything and GST amounts are as saved on the bookings; a GST type that does not fit the state is marked "Check".
- Logged-in menu: top bar with dropdowns (`frontend/components/TopNav.js`, styles `.appbar`/`.appnav`), no left sidebar; a new page goes into its `NAV` list there.
- Dashboard (admin + branch) shows DRS pending (in a godown, no DRS: same parcels as "In this godown") and POD pending (out for delivery); a click opens `/pending?type=drs|pod` (`pendingWhere` in `operations.service.js` is the one definition for number and list). Counted at the branch that has the parcel, every month, not only the chosen one. Its buttons open `/drs` or `/pod` with `?branch=&docket=` so the docket is already there.
- Phone (≤ 700px): last block of `frontend/app/globals.css`. Every `.data-table` becomes cards by itself (`frontend/components/MobileTables.js` copies the column names to the cells; `.compact` tables stay tables), so write normal tables with a `<thead>`; form fields stay 16px or bigger (else an iPhone zooms), buttons 44px high; printing is never changed by it.
- Installed app (PWA): `app/manifest.js` (never change `id`), opens on `/start` (the login used on this device, `sec_type` in localStorage, else the website with the Track box). Phones get our own install card (`components/InstallApp.js`, `lib/install.js`; iPhone = three steps), 5 seconds after the website is opened, never on a login form, 30 days quiet after ✕; "Install app" is also in the user menu. `components/AppMode.js`: in the installed app print pages open in the same window (`PrintBar.js` has the Back button). `public/sw.js` only shows `offline.html` without internet and must never cache data. Install window pictures: `public/pwa/`.
- Charts: hand-made SVG in `frontend/components/charts/` (colours `--series-1..3` validated for colour-blind safety); every chart has a legend, tooltip and a table view.
- Forms must work with keyboard + barcode/QR scanner gun (types value + Enter). Enter = next field; Ctrl/Cmd+S = save. Account Booking: Enter on the empty e-way bill box (last field) saves the booking.
- Roles: `ADMIN` (one), `BRANCH` (`users.branchId`, one per branch), `PARTY` (`users.partyId`; UI calls it "Client"). `/login` chooser → `/login/admin|branch|client`; the API rejects a login on the wrong type (`loginAs`). Bookings get `branchId` from `bookingBranchFor(user)` (branch → own, admin → hub); GST compares the destination with that branch's state, unless the client has a GST type ticked (`parties.gst_type`: CGST + SGST or IGST, Account Booking only); changing it also updates the GST on that client's saved account bookings, so bills agree. Branch users may only read their own branch's data.
- Login lasts only while the tab is open: the cookie has no expiry (browser-session) and each tab gets a `sec_tab` sessionStorage mark at login (`frontend/lib/tab-session.js`). Refresh keeps the login; a freshly opened tab without the mark logs out and goes to /login; tabs opened from a logged-in tab (Print) join via BroadcastChannel.
- Auth: DB sessions in httpOnly cookie `sec_session`; passkeys via @simplewebauthn (login button "Login with Touch"; My Account → "+ Add fingerprint", `frontend/components/AddFingerprint.js`: animated set-up window that follows the real steps, "Complete" only after the server saved it; the device reads the finger, a website never gets it, and one set-up covers every finger saved on that device); OTP mail via SMTP (printed in terminal when SMTP is unset). Protect API routes with `requireAuth` / `requireRole(...)`. Public pages are listed in `frontend/proxy.js`.
- Route groups: `frontend/app/(public)/` = website, tracking, login (no auth); `frontend/app/(app)/` = logged-in software.
- Public tracking shows only status history, places and dates — never names, phones, addresses or amounts.
- Seeded test logins are for local testing only: remind the user to change them before any VPS deploy; force a password change before going live.
- Testing against the local DB: create rows with a `ZZTEST` prefix and delete only those; never truncate tables or delete all sessions (the user tests in the same DB).
- Tests: `npm test` (node:test, backend). Frontend check: `npm run build --prefix frontend`.

## Full plan

### 1. Public website (no login)
Home page: hero, services, about, branches, contact (lorem ipsum for now). **Track Shipment** box at the top: docket number → full status history, no login. Walk-in cash customers only track, never log in. **Login** button top right.

### 2. Login and roles
Login page offers **Admin**, **Branch**, **Party**.
- Admin: exactly ONE account, full access.
- Branch: one login per branch (admin creates), limited to own branch.
- Party: one login per account customer, sees only its own data (read-only).
Security: DB sessions + secure httpOnly cookie (admin can log out/block any user instantly); passkeys (Touch ID / phone fingerprint / Face ID); password reset by email OTP (Hostinger SMTP; terminal in local). Test logins for all three types listed in README.md; force password change before going live.

### 3. Permissions
- Admin: everything (branches, parties, bookings, tracking, manifests, POD, billing, rates, settings, users, reports).
- Branch: own branch only — Cash + Account Booking, own parties, bookings, manifests, POD, tracking. Cannot change settings, rate cards, GST, other branches' data or users. Cannot delete bookings (requests cancel; admin approves).
- Deleting a booking: admin only, permanent (`DELETE /api/bookings/:id`, `DeleteBookingButton.js` in Booking History and client history).
- Party: own shipments, bills, reports (read-only).

### 4. Rates and freight
No freight rate in Settings (the single `freight_rate` setting is replaced in phase 3). **Rate cards** (₹/kg, state-wise) on an admin "Rate Card" page: a **default** card (Cash Booking) and optional per-party cards (else default). Freight = chargeable weight × destination-state rate. Account Booking: freight and fuel automatic and locked. Cash Booking: rate and fuel charge editable on the form.

### 5. Weight logic (Cash + Account Booking)
Actual weight by hand; box rows L×W×H cm + qty (add/remove); volumetric per box = L×W×H ÷ 27000 × 6, total = sum; chargeable = higher of actual/volumetric, rounded UP to next 0.5 kg. 27000, 6, rounding step are admin settings.

### 6. Cash Booking (walk-in)
Order: Docket No. (scanner; cursor starts here; warn on duplicate) · Date (today) · Destination State → City (searchable) · Sender Name, Sender Phone · Receiver Name, Receiver Phone, Receiver Address · Invoice Bill No. · Invoice Amount · E-way Bill Numbers (optional, multiple, scannable) · Total Boxes · Actual Weight, Box Dimensions, Volumetric + Chargeable (auto) · Charges: Freight (auto, locked), Fuel (auto, % setting, default 10), Docket (manual), **To Pay** checkbox (show "TO PAY" clearly) · Totals live: Total Charge, GST (same state as booking branch → CGST 9 + SGST 9, else IGST 18; rate is a setting), Grand Total. Save → print docket/label **with barcode**, clear form, cursor back on Docket.

### 7. Account Holders (parties)
Business customers billed monthly. Admin (and branch for its own) add/edit/deactivate. Fields: party name, contact person, phone, email, GST number, billing address, branch, credit limit, own rate card, login.

### 8. Account Booking
Same as Cash Booking plus: **Party Name** at top (searchable); rates from the party's rate card; no cash — added to party account; extra manual charges on the bill: **Handling**, **ODA** (out of delivery area), **Repeat Delivery** (also addable later from the shipment page).

### 9. Operations
Outward Manifest (scan dockets out to another branch/hub; print/export) · Inward Manifest (receiving branch scans in; missing/extra highlighted) · Out for Delivery + Delivered by scan · Delivery attempt failed with reason; re-attempt auto-adds Repeat Delivery Charge for parties · POD image upload/scan per docket · Tracking history: booked → outward → inward → out for delivery → delivered (date, time, branch) · **Scanner Test** in settings.

### 10. Billing
Monthly GST invoice per party (account bookings + extra charges), printable PDF · **Generate Bill** (till date, one click) · payment entry, outstanding per party · **CA Export** (invoices + GST summary to Excel/CSV) · printable cash receipts.

### 11. Dashboards (real-time via WebSockets)
Admin: today/month bookings, parcels, revenue, profit, cash vs account; daily/monthly trend charts; branch-wise and party-wise; drill into branch → parties/bookings/deliveries and party → shipments/tracking/bills/outstanding; alerts for pending deliveries, failed attempts, missing POD. Branch: same, own data. Party (own menu): My Shipments (live tracking), month parcels/amount, charts, monthly bill, total till date, outstanding, Generate Bill, download invoices.

### 12. Automatic emails (no WhatsApp)
Invoice email to parties, POD email on delivery, daily summary to admin (Hostinger SMTP; terminal in local).

### 13. Reliability
PM2 auto-restart · daily DB backup + copy to Google Drive · "Report Problem" button that emails error details to the owner · activity log (who created/edited/cancelled what, when).

## Build phases
1. ✅ Rename to Shree Express Cargo + public website with tracking (+ PWA install)
2. ✅ Three-type login (Admin/Branch/Party), roles and permissions
3. Rate Card page + update Cash Booking (new fields, freight/fuel from rate card, barcode label)
4. Account Holders + Account Booking (core done early: clients with details, Account Booking with Handling/ODA; still to do: Repeat Delivery charge)
5. ✅ Manifests, delivery status, failed attempts, POD (still to do: Repeat Delivery charge on re-attempt, Scanner Test)
6. Billing: monthly invoice, Generate Bill, payments, CA export
7. Dashboards (admin, branch, party) with real-time updates and charts (done early without real-time: dashboard, Revenue, Expenses, Clients history, Booking History; still to do: WebSocket live updates)
8. Emails, backups, Report Problem, activity log
9. Final review, then Hostinger VPS deployment steps

## Already built before this plan (to be updated by the phases above)
Cash Booking (scanner docket, state→city, dimensions, auto freight/fuel from a single `freight_rate`, multiple e-way bills, To Pay, GST, print) · Login (email+password, passkeys, OTP reset) · Settings screen (admin) · Users screen (admin).
