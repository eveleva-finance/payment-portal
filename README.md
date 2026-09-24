# Payment Request Portal — Phase 1 demo

A working demo of Phase 1 of the payment request portal from [`payment-request-portal-design.md`](./payment-request-portal-design.md):

**upload a PDF invoice → the system reads it and fills in the fields (amount, currency, vendor, bank details) → the requester reviews and confirms → the request moves through statuses up to Approved → every action is written to a journal (audit log).**

## What's here and what isn't

This is a demo, not a full implementation of the design doc. It's deliberately simple and uses no paid services:

- **Included**: PDF upload, field extraction from the PDF's text layer (no OCR, no paid AI — just keyword heuristics in English/Ukrainian/Russian), a review-and-confirm screen, a simplified status chain `Extracting → Awaiting Confirmation → FC Review → Approved/Rejected`, an immutable event journal (written to the DB, with `UPDATE`/`DELETE` blocked by a Postgres trigger).
- **Not included** (these are later phases per the design doc, see section 12): the three-stage budget owner → controller → CFO chain, thresholds and `routing_config`, recurring-payment mandates, the beneficiary registry and verification, payment instruction assembly and bank export, the Slack bot, Cloudflare Access authentication, the Google Sheet mirror.
- For the demo, the "requester" and "Financial Controller" roles are just two screens in one interface with no login; who uses them and how is set manually (the "Requester" / "Controller" field in the form).

## Stack

- **Next.js 16 (App Router) + TypeScript** — one deployable, pages and API routes in a single app.
- **PostgreSQL** via Prisma — in production this is a plain Postgres database hosted on Supabase (Supabase is used purely as Postgres hosting, no Row Level Security, Realtime, or other add-ons).
- **Object storage** — Supabase Storage, but over the plain S3 protocol via `@aws-sdk/client-s3` (no Supabase-specific SDK). Locally, if the S3 variables aren't set, files are simply saved to disk.
- **pdf-parse** — extracts the PDF's text layer, no OCR and no calls to any AI/LLM API.
- Every service used (Supabase, Render) is on a free tier.

## Repository layout

```
payment-portal/
  prisma/schema.prisma        # data model: requests + event journal
  prisma/migrations/          # migrations, including the append-only journal trigger
  src/lib/extract.ts          # PDF -> fields parsing
  src/lib/statemachine.ts     # the single point that changes status + writes the journal
  src/lib/storage.ts          # S3 adapter (Supabase Storage) / local disk
  src/app/                    # Next.js pages and API routes
  src/components/             # client components (upload form, request screen)
  scripts/generate-test-invoices.ts  # test PDF invoice generator
  test-invoices/              # 3 ready-made test invoices
  assets/fonts/NotoSans.ttf   # font with Cyrillic support for the invoice generator (SIL OFL, free license)
```

## Running locally

You'll need: **Node.js 20+** and access to any **PostgreSQL** database (easiest: a local Postgres, or a free Supabase project — see below).

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the environment file and set the database connection string:

   ```bash
   cp .env.example .env
   ```

   `.env.example` already points at a local Postgres by default (`localhost:5432`, database `payment_portal`, user/password `postgres`/`postgres`). If you don't have that database, create it (`createdb payment_portal`), or paste a Supabase connection string straight into `DATABASE_URL` (see the next section).

   The `S3_*` variables can be left empty — uploaded PDFs will then be saved straight to disk under `.data/uploads` (fine for trying it out locally, but **not suitable for Render** — its disk is ephemeral, see the deploy section).

3. Apply migrations (creates the `payment_requests` and `request_events` tables plus the append-only journal trigger):

   ```bash
   npx prisma migrate deploy
   ```

4. Generate the 3 test invoices (or just use the ready-made files already in `test-invoices/`):

   ```bash
   npm run seed:invoices
   ```

5. Start the app:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) — you'll see the invoice upload form and the list of requests.

### Walking through the scenario

1. On the home page, upload one of the `test-invoices/*.pdf` files (or your own PDF invoice with a text layer — not a scan).
2. The system creates a request, reads the PDF, and opens its card in status "Awaiting Confirmation" — the fields are already filled in, each one labeled with how confidently it was recognized.
3. Review/fix the fields and click "Confirm and send for review" — the status becomes "FC Review".
4. On the same screen (the controller's role) — "Approve", "Reject" (a reason is required), or "Return for correction" (also with a reason; the request goes back to the confirmation screen).
5. At the bottom of the card — the journal: who did what, when, and which status transition it triggered. The journal is immutable at the database level: a `request_events` row can be neither changed nor deleted (enforced by a Postgres trigger, not just application code).

## Three test invoices

`test-invoices/` (generated by `scripts/generate-test-invoices.ts`) contains three deliberately different sample PDFs, to show that extraction isn't tuned to just one template:

| File | Vendor | Currency | Bank details | Language |
|---|---|---|---|---|
| `invoice-1-techsupply-usd.pdf` | TechSupply Inc. (USA) | USD | account number + ABA routing number, no IBAN | English |
| `invoice-2-baltic-eur.pdf` | Baltic Logistics SIA (Latvia) | EUR | IBAN + SWIFT | English |
| `invoice-3-kyivenergobud-uah.pdf` | ТОВ «Київенергобуд» (Ukraine) | UAH | IBAN + MFO | Ukrainian |

The third invoice is intentionally in Ukrainian — it's sample data exercising the extractor's multilingual label matching (per the design doc's own open question on invoice languages, §11 item 5), not part of the application's own interface.

Regenerate them (e.g. after editing the script) with `npm run seed:invoices` — the files will be overwritten.

## Setting up Supabase (Postgres + Storage as plain Postgres/S3)

Only the free Supabase tier is needed.

1. Sign up at [supabase.com](https://supabase.com) and create a new project (Free plan).
2. **Database**: Project Settings → Database → Connection string → the *Transaction pooler* tab (better suited to serverless/Render than a direct connection). Copy the string into `DATABASE_URL` in `.env` (or into Render's environment variables).
3. **File storage**: Storage → create a new bucket, e.g. `invoices` (it can be private — in this demo, files are only ever accessed through the app's own `/api/files/[id]` route, no publicly reachable URL is needed).
4. Still under Storage → Settings, enable **S3 Connection** and copy:
   - `S3 endpoint` → the `S3_ENDPOINT` variable
   - `Region` → `S3_REGION`
   - create an **Access key** (S3-compatible credentials, separate from Supabase's regular service-role key) → `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`
5. `S3_BUCKET` — the bucket name from step 3.

The app talks to this bucket through the plain `@aws-sdk/client-s3` (see `src/lib/storage.ts`) — Supabase-specific features (Storage RLS policies, `supabase-js`, Realtime, etc.) are not used.

## Deploying to Render (free tier)

1. Push the repository to GitHub/GitLab and, on [render.com](https://render.com), create a **Web Service** pointing at it.
2. Plan — **Free**.
3. **Build Command**:

   ```bash
   npm install && npm run build
   ```

4. **Start Command**:

   ```bash
   npm run start
   ```

   `npm run start` applies migrations itself (`prisma migrate deploy`) before starting `next start` — so a Render deploy doesn't break even if the Build Command doesn't run migrations separately. The command is idempotent: on an already-migrated database it's a no-op.

5. Environment variables:
   - `DATABASE_URL` — the connection string from Supabase (step 2 above). It must be available at start time, not just build time, since that's when migrations actually run.
   - `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` — from Supabase Storage (steps 3–5 above). **This is required on Render** — the free web service's disk is ephemeral and wiped on every deploy/restart; the local-disk fallback (used locally when these variables are unset) cannot persist files there.
6. Save and deploy. Render will build the project, apply Prisma migrations against the Supabase database on start, and run `next start`.

**If, after a successful deploy, the app crashes with an error like `The table 'public.payment_requests' does not exist`** — it means `DATABASE_URL` wasn't set (or pointed somewhere else) at the very first start, so migrations never ran. Check the environment variable and trigger a Manual Deploy again — `npm run start` will apply migrations on the next boot.

Render's free plan puts the app to sleep after a period of inactivity and wakes it on the next request (normal for a demo — the first request after idling will take a few seconds longer).

## Useful commands

```bash
npm run dev                # run in development mode
npm run build               # production build
npm run start                # run the built app (also applies migrations)
npx prisma migrate dev      # create a new migration after editing prisma/schema.prisma (local)
npx prisma migrate deploy   # apply migrations non-interactively (used on Render)
npx prisma studio            # browse/edit the DB data in a browser
npm run seed:invoices        # (re)generate the 3 test PDF invoices
```
