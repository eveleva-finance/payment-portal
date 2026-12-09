# Payment Request Portal — Phases 1–3 demo

A working demo of Phases 1 through 3 of the payment request portal from [`payment-request-portal-design.md`](./payment-request-portal-design.md):

**upload a PDF invoice → the system reads it and fills in the fields (amount, currency, vendor, bank details) → the requester reviews and confirms → the vendor's bank details are checked against a registry → the requester and the request move through statuses up to Approved, with a payment instruction built and validated on approval → every action is written to a journal (audit log).**

## What's here and what isn't

This is a demo, not a full implementation of the design doc. It's deliberately simple and uses no paid services:

- **Phase 1 — included**: PDF upload, field extraction from the PDF's text layer (no OCR, no paid AI — just keyword heuristics in English/Ukrainian/Russian), a review-and-confirm screen, a simplified status chain `Extracting → Awaiting Confirmation → FC Review → Approved/Rejected` (Phase 3 inserts two more possible stages — see below), an immutable event journal (written to the DB, with `UPDATE`/`DELETE` blocked by a Postgres trigger).
- **Phase 2 — included**:
  - A beneficiary registry matched by vendor name, with the design doc's `beneficiary_status` concept (`NEW` / `MATCHED` / `MISMATCH`) shown on the review screen; bank-detail changes never edit a record in place — they supersede it with a new, unverified one.
  - Approval is blocked for a `NEW` or `MISMATCH` beneficiary until it's verified by a signed-in Vendor Administrator, who must not be the request's requester; at or above `vendor_two_verifier_threshold_usd` (seeded $10,000, editable at `/routing-config`) a second, different Vendor Administrator must independently verify the same record before approval.
  - **Segregation of duties (§6b)**: every user has exactly one role, and a cost centre's owner must be a Budget Owner account — so a Vendor Administrator can never also be a budget owner or the CFO (see `src/lib/roles.ts`).
  - **Payment means matrix (§3 `payment_means`)**: a currency → rail lookup (`src/lib/paymentMeans.ts`) resolves `wire` / `sepa` / `local` for USD/EUR/UAH/PLN/GBP; CAD is seeded **inactive**, and approval is hard-blocked for any currency with no active row — mirroring "no active `payment_means` row, no request through this entity."
  - **Structured purpose-of-payment codes (§11 item 6)**: required and validated at confirmation for UAH and PLN (`src/lib/purposeCodes.ts`), snapshotted onto the payment instruction.
  - **Bank export templates (§3 `bank_export_templates`)**: three reference rows (PrivatBank/UA, Chase/US, mBank/PL) seeded via `npm run seed:bank-templates` and browsable read-only at `/bank-export-templates` — config only, not wired to an actual export (that's Phase 4).
  - An immutable payment-instruction snapshot built on approval, with real checksum validation (IBAN's ISO 7064 MOD 97-10, the US ABA routing-number check digit, and a SWIFT/BIC format check).
- **Phase 3 — included**: the budget-owner ↔ cost-centre mapping (§5), managed through the portal at `/cost-centres` (Super Admin only — page, menu item and changes) rather than hardcoded — add a department and pick its one budget owner from the Budget Owner accounts. Seeded with two to start (`IT` / Avery Chen, `Legal` / Morgan Reyes); more are added through the UI as the real department list grows. Every request is coded to a cost centre at confirmation (required), and goes through a real **Owner Approval** stage — `Awaiting Confirmation → Owner Approval → FC Review → ...` — where only that cost centre's budget owner (signed in) may approve/reject/return it. A cost centre whose owner has no active Budget Owner account skips Owner Approval and forces a CFO approval instead (§5's "owner_unmapped").
  - **Thresholds & `routing_config` (§3)**, managed at `/routing-config`: all 15 of the design doc's seeded keys (CFO thresholds and category lists, stage SLAs, mandate tolerance/duration, the vendor second-verifier threshold, the no-invoice cap, invoice reminders), seen and edited only by the CEO, the CFO and the Super Admin, with a mandatory reason and an append-only `config_versions` diff log. Every request now stamps `configVersionId` at confirmation, per §5's "a request keeps the configuration it started under." Most keys still have no reader — SLA/escalation, mandates and the no-invoice route aren't built — but the two CFO thresholds and category lists now are (next bullet), alongside `vendor_two_verifier_threshold_usd` (replacing what used to be a hardcoded constant).
  - **The CFO Decision stage (§5 stage 3)**: when the FC passes a request on, it's evaluated against the thresholds above; a match sends it to `CFO_DECISION` instead of straight to `Approved`, in one of two modes — **Release** (amount already agreed, only payment timing is in question) or **Approval** (nobody else has decided, or the earlier decision can't be trusted) — shown on its own panel with the reasons it arrived, and only the CFO (or an activated Deputy CFO) may release/approve/reject/return it. This demo has no `stage_triggers` table — only the trigger rows whose underlying data actually exists are evaluated (no invoice, the two amount thresholds, the two cost-centre category lists, a changed/mismatched beneficiary, mandate deviation and no mapped budget owner — see below); "not budgeted" isn't evaluated since that feature doesn't exist here (see `src/lib/cfoTrigger.ts`). No bulk actions, no separate Release/Approval tabs — one request, one screen, same as every other stage in this demo.
  - **Recurring-payment mandates (§5 "Mandate matching", §3 `payment_mandates`)**, managed at `/mandates`: a standing CFO + budget-owner pre-approval for a given vendor, currency and amount. A matching invoice within tolerance skips Owner Approval entirely and goes straight to FC Review, carrying the mandate's own cost-centre coding; one outside tolerance, or against a suspended mandate, takes the ordinary chain but always reaches the CFO via the "Mandate deviation" trigger. A claimed draw is logged per period (`mandate_draws`), with a database trigger (not just application code) refusing a second draw past `max_draws_per_period`. No `one_off_schedule` mandates, no supersession workflow, no nightly expiry job (`valid_to` is checked live instead), and no cascade from a superseded beneficiary to its mandates — see `src/lib/mandates.ts` / `src/lib/mandateMatch.ts` for the full list of what this slice leaves out.
  - **Payment step after approval (not in the design doc — added for this demo)**: an approved request keeps its `Approved` status and gets a separate payment status — `To be paid` automatically on approval, then `Paid` with the payment date once a **Payment Officer** (its own role, approves nothing) marks it on the request page. Paid is final; it's logged in the journal and shown in its own "Payment" column and tabs on the Requests list. Whoever gives the final approval (the FC, or the CFO when it reaches them) also schedules the payment: the next payment run (Tuesday or Friday) by default, or any other working day picked in a calendar that marks weekends and Ukrainian / US public holidays and won't let them be chosen (statutory holidays computed by rule — see `src/lib/paymentDays.ts`); the CFO can also mark it urgent. The Payment Officer's queue lists urgent payments first, then by date.
  - **Reports (§10 — three of the standing reports)**: *Cost Centre Spend* (requests submitted in the period, by cost centre and currency — approved, paid, still in approval, rejected, with per-currency totals; never summed across currencies — plus every request with its requester, budget-owner approval (or why it was skipped), final approver and payer entity), *Approval Performance* (time spent at each stage — requester confirmation, owner approval, FC review, CFO decision, payment — worked out from the journal, with decided / returned / rejected counts, average, median and longest time, what waits now, and each approver's decisions and average time) and *Vendor Register* (every new vendor, bank-details change and verification in a period, with who, when and the request the details came from). For the FC, CFO / Deputy CFO, CEO and Super Admin; each report covers a chosen period (last 90 days by default). Calendar time, not business hours. **Column filters**, Excel-style: a funnel in a column header opens that column's filter, and the filters in force show as removable chips above the report. Every column has one, chosen by its kind (`src/lib/columnFilters.ts`): a list to pick from, "contains" text, a number (exact or from–to; durations in hours) or a date range. Rows are filtered in memory on the server, and Cost Centre Spend's summary is built from the filtered requests. Amounts carry no currency of their own — a Currency column follows them. **Export ▾** next to Apply downloads the period and filters on screen as Excel (.xlsx, one sheet per table, via `exceljs`) or CSV (UTF-8 with BOM — opens in Excel, imports into Google Sheets), or prints the page for "Save as PDF". No scheduled publication, and no direct Google Sheets upload (that would need a Google connection).
  - **The no-invoice route (§9a)**: a second entry point on the home page ("No invoice") for a payment that genuinely never produces one — a bank charge, a deposit, a statutory payment. No file, no extraction: the draft opens empty and the requester fills in every field by hand on the same confirmation screen the ordinary flow uses. Gated on a closed, hardcoded reason list (`src/lib/noInvoiceReasons.ts` — no free text except the "Other" reason, which requires a note) and a hard amount cap (`no_invoice_max_usd`, seeded $1,000, editable at `/routing-config`) enforced at confirmation — over the cap, confirmation is refused and the request stays with the requester. Always forces `CFO Decision` in approval mode, regardless of amount or category (a reserved trigger, same as the design doc's), and never matches a mandate. No substitute-document upload (the design's `requires_document` evidence flow) and no `mandate_shadow` detection.
  - **Re-coding (§5)**: the FC's desk has a "Re-code" action alongside Approve/Return/Reject — sends the request to a different cost centre's budget owner (with a reason, shown in the journal as a resolved cost-centre diff, not a raw ID) and routes it through `OWNER_APPROVAL` again under the new owner. Barred for a matched mandate draw, whose coding comes from the mandate — "if a draw is genuinely mis-coded, the mandate is wrong and the fix is to supersede it" (not built; superseding a mandate is out of scope, see the mandates section below).
  - **Delegation (§7)**, managed at `/delegations`: a signed-in budget owner can delegate their cost centre(s) to another user for a date range; an active delegate may then act on Owner Approval — and create a mandate as the owner — exactly as the owner would, with the journal noting who they stood in for. Separately, the CEO or CFO can activate the Deputy CFO (any user with that role), either `STANDING` (always) or for a dated `ABSENCE` window; an active deputy may act anywhere the CFO can — CFO Decision, mandate sign-off, mandate suspend/reactivate.
- **Not included** (later phases per the design doc, see section 12): evidence/substitute-document upload anywhere in the app, actually assembling and exporting a batch file to a bank, the Slack bot, Cloudflare Access authentication, the Google Sheet mirror.
- **Pending (not design-doc scope, UI follow-up):** the UI still has no formal design system — just the hand-rolled `src/app/globals.css` (CSS variables + a handful of utility classes) that every page reuses. Migrating onto a component library was discussed and deferred; shortlist was shadcn/ui (on Radix + Tailwind) as the best fit for this stack — easiest to adopt incrementally (one component at a time, no rewrite), no added runtime/bundle cost since it compiles away, and it doesn't fight the Server-Components-by-default architecture the way a CSS-in-JS library (Mantine/Chakra) or a heavy all-in-one kit (Ant Design) would.
- **Pending: "Sign in with Google" for the company domain** (design doc §2 "Identity"). Employees should get in with one click on their work Google account — no password, no invitation — and land as Requesters, with every other role still assigned by a Super Admin. Needs a Google Cloud OAuth client (client ID/secret in Render); deferred. Until then, the `OPEN_REQUESTER_SIGNUP` test mode below stands in for it.
- **Every action is taken as the signed-in user and checked against their role** (`src/lib/permissions.ts`) — see "Authentication & user roles" below for who may do what. Simplification: the rest of the schema still refers to people by name (requester, cost-centre owner, delegations), so user names are kept unique.

## Stack

- **Next.js 16 (App Router) + TypeScript** — one deployable, pages and API routes in a single app.
- **PostgreSQL** via Prisma — in production this is a plain Postgres database hosted on Supabase (Supabase is used purely as Postgres hosting, no Row Level Security, Realtime, or other add-ons).
- **Object storage** — Supabase Storage, but over the plain S3 protocol via `@aws-sdk/client-s3` (no Supabase-specific SDK). Locally, if the S3 variables aren't set, files are simply saved to disk.
- **pdfjs-dist** — extracts the PDF's text layer, no OCR and no calls to any AI/LLM API. Requires **Node.js ≥ 22.13** (see `.node-version` / `package.json#engines`) — an earlier attempt used the unmaintained `pdf-parse` wrapper, which threw on at least one production host on a file that parsed fine everywhere else.
- Every service used (Supabase, Render) is on a free tier.

## Repository layout

```
payment-portal/
  prisma/schema.prisma          # data model: requests, event journal, beneficiaries, payment instructions
  prisma/migrations/            # migrations, including the append-only journal trigger
  src/lib/extract.ts            # PDF -> fields parsing
  src/lib/statemachine.ts       # the single point that changes status + writes the journal
  src/lib/storage.ts            # S3 adapter (Supabase Storage) / local disk
  src/lib/beneficiary.ts        # Phase 2: vendor/bank-details matching against the registry
  src/lib/paymentInstruction.ts # Phase 2: payment instruction snapshot + checksum validation
  src/lib/roles.ts              # the second-verifier amount rule; segregation of duties note (one role per user)
  src/lib/permissions.ts        # who may do what — every check reads the signed-in user's role
  src/lib/paymentMeans.ts       # Phase 2: currency -> rail matrix + the active/inactive gate
  src/lib/purposeCodes.ts       # Phase 2: structured purpose-of-payment codes for UAH/PLN
  src/app/bank-export-templates/page.tsx  # Phase 2: read-only bank_export_templates browser
  src/lib/costCentres.ts        # Phase 3: budget-owner <-> cost-centre mapping
  src/app/cost-centres/page.tsx # Phase 3: cost-centre register + add-a-department form
  src/app/api/requests/[id]/owner-review/route.ts  # Phase 3: Owner Approval stage actions
  src/lib/routingConfig.ts      # Phase 3: routing_config key registry, CEO/CFO edit + versioning
  src/app/routing-config/page.tsx  # Phase 3: thresholds/routing_config admin screen
  src/lib/cfoTrigger.ts         # Phase 3: stage-3 trigger evaluation (release vs. approval vs. neither)
  src/app/api/requests/[id]/cfo-decision/route.ts  # Phase 3: CFO Decision stage actions
  src/lib/mandates.ts           # Phase 3: mandate creation, validation, suspend/reactivate
  src/lib/mandateMatch.ts       # Phase 3: mandate matching + draw claiming
  src/app/mandates/page.tsx     # Phase 3: mandate register + create-mandate form
  src/lib/noInvoiceReasons.ts   # Phase 3: the no-invoice route's closed reason list
  src/app/api/requests/no-invoice/route.ts  # Phase 3: no-invoice request creation (manual entry)
  src/lib/delegation.ts         # Phase 3: owner delegation + CFO deputy activation/access checks
  src/app/delegations/page.tsx  # Phase 3: delegation + deputy admin screen
  src/lib/auth.ts               # login sessions: signed cookie, invitation/reset links, password login, Super Admin bootstrap
  src/lib/users.ts              # user registry: invite, list, activate/deactivate
  src/lib/userRoles.ts          # UserRole labels + "what this role can do" descriptions
  src/lib/mailer.ts             # login-link email (Gmail SMTP) / console fallback
  src/proxy.ts                  # session wall in front of every page and /api/* route
  src/app/login/page.tsx        # email + password sign-in
  src/app/set-password/page.tsx # where invitation and reset links land: choose a password
  src/app/forgot-password/page.tsx # email -> new reset link (or the invitation again)
  src/app/users/page.tsx        # user registry admin screen (Super Admin only)
  src/lib/password.ts           # optional password login: scrypt hash + verify
  src/app/account/page.tsx      # personal profile + set/change password
  src/app/                      # Next.js pages and API routes
  src/components/               # client components (upload form, request screen)
  scripts/generate-test-invoices.ts       # test PDF invoice generator
  scripts/seed-bank-export-templates.ts   # seeds the bank_export_templates reference rows
  scripts/seed-cost-centres.ts            # seeds the first two cost centres (IT, Legal)
  scripts/seed-routing-config.ts          # seeds routing_config's 15 keys + the initial config_versions row
  test-invoices/                # 6 ready-made test invoices
  assets/fonts/NotoSans.ttf     # font with Cyrillic support for the invoice generator (SIL OFL, free license)
```

## Running locally

You'll need: **Node.js 22.13+** (pinned in `.node-version`; `pdfjs-dist` requires it) and access to any **PostgreSQL** database (easiest: a local Postgres, or a free Supabase project — see below).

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

   Set `SESSION_SECRET` (any long random string, e.g. `openssl rand -hex 32`), `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` (your own bootstrap address and first password for this local copy) — required, the app refuses every page without them. The email variables can be left empty: with no email backend, invitation and reset links are printed to the terminal running `npm run dev` instead of emailed (see "Authentication & user roles" below).

3. Apply migrations (creates the `payment_requests`, `request_events`, `beneficiaries`, `payment_instructions`, `bank_export_templates` and `cost_centres` tables, plus the append-only journal trigger):

   ```bash
   npx prisma migrate deploy
   ```

4. Generate the 6 test invoices (or just use the ready-made files already in `test-invoices/`), and seed the reference bank export templates and the first two cost centres:

   ```bash
   npm run seed:invoices
   npm run seed:bank-templates
   npm run seed:cost-centres
   ```

5. Start the app:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) — it redirects to `/login`. Sign in with your `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` — you're in as the Super Admin. With no email backend set, invitation links are printed to the terminal (`[mailer] No email backend configured — ...`) and also shown on screen when you invite someone. From there, invite any other test users you need at `/users`.

### Walking through the scenario

1. On the home page, upload one of the `test-invoices/*.pdf` files (or your own PDF invoice with a text layer — not a scan).
2. The system creates a request, reads the PDF, and opens its card in status "Awaiting Confirmation" — the fields are already filled in, each one labeled with how confidently it was recognized.
3. Review/fix the fields and click "Confirm and send for review" — the status becomes "FC Review" (or "Owner Approval" first, if a cost centre was picked — see below). At this point the confirmed vendor and bank details are matched against the beneficiary registry. If the currency is UAH or PLN, a "Purpose-of-payment code" dropdown appears and a selection is required before confirming (§11 item 6).
4. On the same screen (the controller's role) you'll see a banner naming the beneficiary status:
   - **New vendor — not yet verified**, or **bank details changed since last payment**: the "Approve" button is disabled until a signed-in Vendor Administrator clicks "Verify beneficiary" on the same screen. Everyone else sees who it's waiting for; the Vendor Administrator who raised the request can't verify it.
   - **At or above $10,000**: after that first verification, a *different* Vendor Administrator must also click "Confirm second verification" — "Approve" stays disabled until they do.
   - **Matches this vendor's verified record**: nothing to do, "Approve" works right away.
5. "Approve", "Reject" (a reason is required), or "Return for correction" (also with a reason; the request goes back to the confirmation screen). Approval is also blocked outright if the request's currency has no active payment means (§3) — try changing a request's currency to `CAD` before confirming to see this (seeded inactive, per §11 item 4's open question). Clicking "Approve" checks the request against the CFO thresholds at `/routing-config` (see "CFO Decision" below): if none fire, it goes straight to "Approved" with a payment instruction built and checksum-validated; if one does, it stops at "CFO Decision" instead, and only the CFO (or an activated Deputy CFO) can take it from there.
6. At the bottom of the card — the journal: who did what, when, and which status transition it triggered. The journal is immutable at the database level: a `request_events` row can be neither changed nor deleted (enforced by a Postgres trigger, not just application code).

## Six test invoices

`test-invoices/` (generated by `scripts/generate-test-invoices.ts`) contains six deliberately different sample PDFs — three to show extraction isn't tuned to one template, three more reusing or varying one vendor to exercise the beneficiary registry and the second-verifier threshold:

| File | Vendor | Amount | Currency | Bank details | Language | Beneficiary status |
|---|---|---|---|---|---|---|
| `invoice-1-techsupply-usd.pdf` | TechSupply Inc. (USA) | $4,250 | USD | account number + ABA routing number, no IBAN | English | `NEW` (first invoice from this vendor) |
| `invoice-2-baltic-eur.pdf` | Baltic Logistics SIA (Latvia) | €7,380 | EUR | IBAN + SWIFT | English | `NEW` |
| `invoice-3-kyivenergobud-uah.pdf` | ТОВ «Київенергобуд» (Ukraine) | ₴128,400 | UAH | IBAN + MFO | Ukrainian | `NEW` |
| `invoice-4-techsupply-usd-repeat.pdf` | TechSupply Inc. (USA) | $1,150 | USD | same account/routing number as invoice 1 | English | `MATCHED` — upload invoice 1 first |
| `invoice-5-techsupply-usd-changed-bank.pdf` | TechSupply Inc. (USA) | $3,100 | USD | a different bank, in a different country, with a deliberately checksum-invalid IBAN | English | `MISMATCH` — upload invoice 1 first; its payment instruction also fails IBAN validation on approval |
| `invoice-6-highland-usd-large.pdf` | Highland Industrial Partners LLC (USA) | $18,500 | USD | account number + ABA routing number, no IBAN | English | `NEW`, and **above the $10,000 second-verifier threshold** — needs two different Vendor Administrators before "Approve" unlocks |

The third invoice is intentionally in Ukrainian — it's sample data exercising the extractor's multilingual label matching (per the design doc's own open question on invoice languages, §11 item 5), not part of the application's own interface.

To see `MATCHED` and `MISMATCH` in action, upload and approve invoice 1 first (so TechSupply Inc. has a verified beneficiary on file), then upload invoice 4 (approves immediately) and invoice 5 (blocked until re-verified, and its payment instruction comes out invalid even after verification — verifying a beneficiary vouches for who it is, not that the IBAN was typed correctly).

To see the second-verifier gate, upload invoice 6 on its own: verify as one Vendor Administrator, note that "Approve" is still disabled, then sign in as a second Vendor Administrator and confirm — "Approve" unlocks only once both have signed off.

Regenerate them (e.g. after editing the script) with `npm run seed:invoices` — the files will be overwritten.

## Payment means, purpose codes, and bank export templates

Three more §3/§11 config pieces, demonstrated without a full admin UI:

- **Payment means (`src/lib/paymentMeans.ts`)** — a currency → rail lookup, seeded for USD, EUR, UAH, PLN and GBP (all active) and CAD (inactive). Approval is hard-blocked for a currency with no active row. Change a confirmed request's currency to `CAD` to see the block on "Approve".
- **Purpose codes (`src/lib/purposeCodes.ts`)** — a structured purpose-of-payment code list, required only for UAH and PLN. The confirm screen shows a dropdown exactly when the currency needs one; the API rejects confirmation without a valid code.
- **Bank export templates (the `BankExportTemplate` model in `prisma/schema.prisma` + `scripts/seed-bank-export-templates.ts`)** — three reference rows (PrivatBank/UA, Chase/US, mBank/PL), each with an ordered column spec, delimiter, date format and decimal separator. Browse them read-only at `/bank-export-templates` (Super Admin only) (linked from the sidebar as "Export Templates"). Seeded by `npm run seed:bank-templates` (also run automatically by `npm run start`). These rows are config only — nothing in this demo assembles or exports an actual batch file; that's Phase 4.

All three are name-based, hardcoded seeds rather than editable config screens — a real payer-entity model is out of scope for this demo. The cost-centre register and the thresholds/`routing_config` screen below are the two exceptions: both are editable through the portal, not hardcoded.

## Cost centres (Phase 3)

The first piece of §5's approval chain: **which named person owns which cost centre** (§12 item 13 — the design doc's own "largest dependency" for the rest of Phase 3, since nothing downstream knows who to route a request to without it).

- Browse departments at `/cost-centres` (linked from the sidebar as "Cost Centres"); the Financial Controller, CFO, CEO or a Super Admin adds one — a name and a budget owner picked from the active Budget Owner accounts.
- Seeded with two to start: `IT` (Avery Chen) and `Legal` (Morgan Reyes) — see `scripts/seed-cost-centres.ts`. Their owners only count once a Budget Owner account with that exact name exists; until then the page flags them and their requests go to the CFO instead. More are added through the form, not by editing code.
- §6b segregation of duties holds by construction: the owner must be a Budget Owner account, and every user has one role, so a Vendor Administrator can't also be a budget owner.
- **Linking a request**: the confirm screen has a required "Cost centre" dropdown (only active cost centres are offered); it's shown on the request going forward and recorded in the journal as a readable name, not a raw ID.
- **Owner Approval stage**: confirming sends the request to `Owner Approval`. Only that cost centre's budget owner, signed in (or their active delegate — see Delegation below), sees the Approve / Return / Reject buttons — approve (→ `FC Review`), reject (→ `Rejected`, reason required), or return for correction (→ `Awaiting Confirmation`, reason required). Everyone else sees who it's waiting for; the Route Handler refuses anyone else with a 403.
- **Unmapped owner**: if no active Budget Owner account matches the cost centre's owner at confirmation, the request skips straight to `FC Review` with `ownerUnmapped` set, and the FC's Approve then always routes it to a CFO approval ("No budget owner mapped").
- **Assigning departments**: when a Super Admin invites a Budget Owner, the invite form asks for their cost centre — picked from a list (the existing ones plus suggested HR, IT, Legal, Marketing, Finance, Admin, Recruiting, Education) or typed in. An existing one gets this person as its owner (replacing the current one); a new name creates the cost centre. More can be given later via Edit role. "Add a department" on `/cost-centres` offers the same suggested names (those not added yet) or a typed one. "Change owner" on `/cost-centres` does the same later. **Remove owner** (the icon next to it) takes the owner away without naming a new one — the department shows "No budget owner" and its requests skip owner approval and need the CFO until "Change owner" gives it one; refused while any of its requests wait at Owner Approval (`CostCentre.ownerName` is nullable for this). Requests already waiting at Owner Approval follow the department to the new owner; the old owner's delegations for it stop applying. `/users` shows each Budget Owner's departments (or "No department yet"). Owner changes aren't journalled — cost centres have no history table in this demo.

## Payer entities (§3 `payer_entities`)

- **`/payer-entities`** lists the Provectus legal entities that pay requests, seeded in the migration with eight short names (Provectus Canada, Inc. · Provectus IT, inc. · Provectus IT Costa Rica S.R.L. · ДАТА РУМ ТОВ · КОВОРК4 ТОВ · КОВОРК45 ТОВ · Провектус IT ТОВ · ФОП Лісневська). The page and its menu item are for the Super Admin, the FC and the Payment Officer; all three add, edit and deactivate entities (icon buttons on each row); a deactivated entity is no longer offered but stays on the requests that name it. The table shows short name (full legal name under it), country, tax ID (labelled ЄДРПОУ / ІПН / EIN / BN / Cédula jurídica by country), base currency, status and the number of requests — a link to the Requests list filtered by that entity (the list has a *Payer entity* filter). The ✎ card adds legal address, VAT status, other spellings, bank accounts, signatory, 1C code and notes. Every field but the short name is optional; the migration fills in only the seeded entities' countries. **Simplification:** plain-text fields — no country/currency reference tables, and bank accounts are free text, not structured rows.
- **Detected at upload**: first by tax ID — an entity whose tax ID (6+ digits, spaces and dashes ignored) appears anywhere in the invoice, if exactly one does; otherwise from the bill-to line ("Bill To", "Customer", "Замовник", "Покупець", "Nabywca"…): every distinctive word of the entity's short name, full legal name or one of its other spellings (legal forms like "Inc.", "ТОВ", "S.R.L." ignored) must be on that line; the longest match wins, a tie or no match leaves it empty ("not recognized"). No fallback to the requester's entity yet.
- **Changed on the request page** through a dropdown of active entities by the **FC** (FC Review, CFO Decision, and while to be paid) and the **Payment Officer** (while to be paid); everyone else sees it read-only. Each change is journalled (`payer_entity_changed`, from → to). The FC can't approve without one. **Simplification:** a change after approval doesn't void the approvals (§9 would) — it's only journalled.

## Thresholds & routing_config (Phase 3)

§3's `routing_config` — "the threshold table, editable by the CEO and the CFO and by nobody else" — as a portal screen at `/routing-config` (linked from the sidebar as "Thresholds"), backed by `src/lib/routingConfig.ts`.

- **All 15 seeded keys** from the design doc's table: the two CFO stage-3 thresholds and two cost-centre category lists, four stage SLAs plus the blocker-urgency override, mandate default tolerance/max duration, the vendor second-verifier threshold, the no-invoice route cap, and the invoice reminder/auto-cancel settings.
- **Seen and edited only by the CEO, the CFO and the Super Admin** — the page, its menu item and its API are closed to every other role. (§3 says "the CEO and the CFO and nobody else"; widened to the Super Admin on request.)
- **A reason is mandatory** on every edit, and every committed change writes one new, append-only `config_versions` row (`UPDATE`/`DELETE` blocked by a Postgres trigger, same as the event journal) with the before/after diff for just the keys that changed — shown as a history list on the same screen.
- **Requests snapshot the version they were confirmed under**: `PaymentRequest.configVersionId` is stamped at confirmation, so a threshold raised later never retroactively changes which config an in-flight request was routed under (§5).
- **What actually reads these values today**: `vendor_two_verifier_threshold_usd` (replacing what used to be a hardcoded constant in `src/lib/roles.ts`); `cfo_release_threshold_usd`, `cfo_approval_threshold_usd`, `cfo_approval_categories` and `cfo_release_categories` (the CFO Decision stage below); and `mandate_default_tolerance_pct` / `mandate_max_duration_months` (the mandates section further down). Try lowering `vendor_two_verifier_threshold_usd` below a pending request's amount and re-check its beneficiary-verification gate, or lowering `cfo_release_threshold_usd` below a confirmed-but-not-yet-FC-reviewed request's amount and watch it route to `CFO Decision` on the FC's next "Approve" click. Every other key is still configuration-only — SLA/escalation and the no-invoice route are later Phase 3 work. The design doc's per-payer-entity/per-cost-centre overrides (`scope`/`scope_id`, most-specific-wins) aren't modeled either — every row here is global.

## CFO Decision (§5 stage 3, Phase 3)

The chain's third and last stage: once the FC passes a request on, it's checked against the thresholds above (`src/lib/cfoTrigger.ts`) and either goes straight to `Approved`, or stops at `CFO Decision` — its own panel on the request page, teal in the status list.

- **Two modes.** **Release** — the amount is already agreed; only payment timing is in question (seeded trigger: amount ≥ `cfo_release_threshold_usd`, or the cost centre is in `cfo_release_categories`). **Approval** — nobody else has decided, or the earlier decision can't be trusted (seeded triggers: the cost centre is in `cfo_approval_categories` — `Legal` by default — the beneficiary's bank details just changed (`MISMATCH`), or the amount ≥ `cfo_approval_threshold_usd`, unset by default). Approval always wins when both would apply. The panel shows which trigger(s) fired, in plain language, and the same four actions as the other stages: the mode-appropriate one (**Release** or **Approve**), **Return for correction**, and **Reject** (reason required for the latter two).
- **Only the signed-in CFO, or a Deputy CFO while activated** (see Delegation below), sees the action buttons; anyone else, including the CEO who shares `routing_config` editing, sees who it's waiting for and is refused by the Route Handler.
- **No `stage_triggers` table.** The design doc's table has nine rows; one depends on a feature this demo doesn't have at all (a `budgeted_declared` field). Only the eight rows whose data genuinely exists are evaluated, hardcoded in `src/lib/cfoTrigger.ts` rather than as editable rows — the design doc's own point that "Finance maintains values; nobody maintains rules" already covers this: the threshold *values* are fully editable at `/routing-config`, only the rule list itself is not.
- **No CFO console, no tabs, no bulk actions.** One request, one screen, approve/release/reject/return — same shape as the Owner Approval and FC Review screens in this demo, not the two-tab, bulk-release, flag-exclusion console §7 describes.
- Reaching `Approved` via CFO Decision builds the same payment-instruction snapshot as reaching it directly from FC Review (`finalizeApprovedPayment` in `src/lib/paymentInstruction.ts` — one function, two callers).

## Mandates (§5 "Mandate matching", §3 `payment_mandates`, Phase 3)

A standing pre-approval over many future payments to one vendor — "the question 'may this payment go through without review' is answered by a decision the CFO actually made, not a pattern inferred from history." Managed at `/mandates` (`src/lib/mandates.ts` for creation/suspension, `src/lib/mandateMatch.ts` for matching and claiming).

- **Two signatures, in order**: the cost centre's budget owner (or their delegate), signed in, creates it — that's the owner's signature — and it waits as **Waiting for CFO**, never matching, until the CFO (or an activated Deputy CFO) clicks **Sign off** on the mandates list. Plus a free-text description of the contract or schedule the mandate rests on.
- **Matching runs at confirmation** (this demo already defers beneficiary matching to confirm rather than extraction, so mandates follow the same point) against the exact vendor (via its beneficiary record) and currency. A match within `tolerance_pct` of the approved amount, with a draw still available this period, and the mandate not suspended, is **MATCHED**: it copies the mandate's cost centre onto the request — discarding whatever the requester picked — and skips straight to FC Review, same as the design's "the mandate already carries this signature." Anything else that still finds a candidate mandate is **DEVIATED**: the ordinary chain applies (owner approval if a cost centre is set, same as an unmandated request), but FC Review's "Approve" always routes it to CFO Decision with a "Mandate deviation" reason, whatever the amount.
- **A draw is claimed only on reaching Approved**, not at match time, in `finalizeApprovedPayment` (same function the CFO Decision stage above already shares). Claimed draws are per calendar period (e.g. `2026-M10` for a monthly mandate) — simplified from the design's periods anchored to the mandate's own `valid_from` date. A second draw past `max_draws_per_period` is refused by a **database trigger**, not application code (see `migration.sql` — `draw_seq`'s cap lives on a different row than the one being inserted, so a plain `CHECK` can't express it); the refusal is caught and logged, and the payment still reaches Approved, it simply isn't counted toward the mandate's period.
- **Suspending a mandate** (CFO only) makes every one of its draws deviate, even a perfectly on-tolerance one — "suspension reaches the CFO rather than quietly dropping its payments into an ordinary owner approval."
- **What this leaves out**: `one_off_schedule` mandates and their instalment table, supersession (a deviation the CFO approves can update the mandate elsewhere; here it can't), a nightly expiry job (`valid_to` is just checked live at match time, so there's no separate `EXPIRED` status), and a cascade from a superseded beneficiary to the mandates pointing at it.

## The no-invoice route (§9a)

"Some payments genuinely never produce an invoice: a prepayment against a contract not yet performed, a deposit, a statutory or tax payment, a bank charge, a court or notary fee." A second entry point on the home page, next to the regular upload form, backed by `src/lib/noInvoiceReasons.ts` and `src/app/api/requests/no-invoice/route.ts`.

- **A closed list of reasons**, not free text: prepayment/advance, deposit, statutory/tax/customs payment, bank charge, court/notary fee, "supplier invoices only after payment", and "Other" (the only one that takes a required note — "what it is, and which FC agreed"). Hardcoded, same pattern as `src/lib/paymentMeans.ts` and `src/lib/purposeCodes.ts`, rather than a Finance-editable `no_invoice_reasons` table.
- **No file, no extraction — manual entry.** Picking a reason creates the request directly in `Awaiting Confirmation` with every field empty; the requester fills in amount, currency, payee and bank details by hand on the exact same confirmation screen the PDF flow uses. The request detail page shows a "No invoice" notice with the reason (and note) instead of a PDF viewer.
- **A hard amount cap**, `no_invoice_max_usd` (seeded $1,000, editable at `/routing-config`), checked at confirmation rather than before the reason is picked (there's no amount to check until the requester types one) — go over it and confirmation is refused with the request still sitting with the requester, matching the design's "a request whose amount is raised past the cap... is returned to the requester."
- **Always a reserved CFO approval.** `no_invoice = true` is the first, unconditional entry in `src/lib/cfoTrigger.ts` — the chain always ends at `CFO Decision` in approval mode, whatever the amount, category or configuration says, and nothing can switch it off since it isn't a config value at all. The budget owner still approves first and the FC still checks, same as any other request with a cost centre.
- **Never matches a mandate.** `mandateState` is forced to `NONE` at confirmation — "a mandate draw is evidenced by the document that arrives each period, and a request with no document is not a draw."
- **What this leaves out**: substitute-document upload (the design's `requires_document` flow, where a reason's supporting file itself runs through extraction), `mandate_shadow` detection (flagging a no-invoice payment to a contractor who separately has an active mandate covering the period), and the quarterly no-invoice usage report.

## Re-coding a cost centre (§5, Phase 3)

The FC's desk confirms coding, not just the beneficiary and payment means — "an FC who re-codes sends it to the correct owner." A "Re-code" action sits below the Approve/Return/Reject row on the FC Review screen.

- **Picks a different cost centre and requires a reason**, same as reject/return. The request transitions `FC_REVIEW → OWNER_APPROVAL` under the *new* cost centre's owner — even for a request that had no cost centre at all and skipped Owner Approval the first time around.
- **The journal shows a resolved diff** (`"IT (Avery Chen)" → "Legal (Morgan Reyes)"`), not a raw cost-centre ID, same pattern as the original cost-centre assignment at confirmation.
- **Barred for a matched mandate draw**: "a mandate draw's coding comes from the mandate, so re-coding one is barred at the desk. If a draw is genuinely mis-coded, the mandate is wrong and the fix is to supersede it." A *deviated* mandate request isn't barred — it already takes the ordinary chain, so re-coding it works like any unmandated request. Mandate supersession itself isn't built (see the Mandates section above), so a genuinely mis-coded mandate has no fix in this demo beyond suspending it.

## Delegation (§7, Phase 3)

Managed at `/delegations` (`src/lib/delegation.ts`). Two independent mechanisms, matching the design doc's two tables:

- **Budget owner delegation** (`owner_delegations`): a signed-in budget owner delegates one cost centre, or every cost centre they own, to another user (picked from a list) for a date range — always their own, never someone else's. An active delegate may then act on Owner Approval exactly like the owner, and create a mandate as the owner's signature; the journal records who they stood in for (e.g. `"... (acting as delegate for Avery Chen)"`).
- **CFO deputy** (`cfo_deputy_activations`): every user with the Deputy CFO role, activated together (no per-deputy activation) only by a signed-in CEO or CFO, in `STANDING` mode (always active) or `ABSENCE` mode (a dated window) — a reason is required either way. An active deputy passes every check that used to be CFO-only: CFO Decision, mandate sign-off, and mandate suspend/reactivate. Revoking sets `revokedAt` rather than deleting the row, so the activation history (and who approved what while it was active) stays on the record.
- **What this leaves out**: `requests.delegated_from_id` (the delegate is the event's actor and the journal comment names the owner, instead of a dedicated column), scoping a delegation to a subset of cost centres beyond "one, or all" (the design's one-row-per-cost-centre model), and the CFO console's "read-only outside an active window, reason shown on disabled buttons" presentation — here an inactive deputy simply gets the same 403 as anyone else unauthorized.

## Authentication & user roles

A real (if deliberately minimal) login. It gates both *who can reach the app* and *which action each person may take*: every action is done as the signed-in user, checked against their one role in `src/lib/permissions.ts` (pages hide the buttons; Route Handlers refuse with a 403 anyway).

| Step | Who may act |
|---|---|
| Raise a request (invoice or no-invoice) | Anyone signed in — always as themselves |
| Confirm / correct it (`Awaiting Confirmation`) | Only the person who raised it |
| Owner Approval | The cost centre's Budget Owner, or their active delegate |
| FC Review (approve / return / reject / re-code) | Financial Controller |
| Verify a new or changed beneficiary | Vendor Administrator — not on their own request; the second verification must be a different one |
| CFO Decision; mandate sign-off, suspend / reactivate | CFO, or Deputy CFO while activated |
| Create a mandate | The cost centre's Budget Owner, or their active delegate |
| Delegate a cost centre | Its Budget Owner |
| Activate / revoke the Deputy CFO; edit Thresholds | CEO or CFO |
| Add a cost centre, change its owner | Financial Controller, CFO, CEO or Super Admin |
| Users | Super Admin (approves nothing) |

- **The first Super Admin is bootstrapped** from the `SUPER_ADMIN_EMAIL` env var: the first time that address signs in with `SUPER_ADMIN_PASSWORD` (or uses "Forgot password?"), its account is created with the `SUPER_ADMIN` role (this only ever fires once — once any `SUPER_ADMIN` row exists, that env var does nothing further). Every other account, **including additional Super Admins**, is created by an existing Super Admin at `/users` — `Super Admin` is just another choice in that form's role dropdown, so there's no hard cap of one. There is no self-service sign-up either way; an email that was never invited gets a plain "hasn't been invited" error, nothing more.
- **Invitation → choose a password → sign in with email + password.** Inviting someone emails them "You're invited to the Payment Request Portal" (who invited them, as which role) with a link to `/set-password`, valid **7 days**. That page shows their name, email and role and asks for a password; saving it accepts the invitation and signs them in. Until then `/users` shows them as **Invited**, afterwards **Active**. From then on they sign in at `/login` with email and password (one generic "Invalid email or password" for every failure, so the form can't be used to find out who's registered).
- **Test mode for requesters — `OPEN_REQUESTER_SIGNUP=true`** (off by default). `/login` gets a second box, "Just submitting an invoice?": anyone, with **any** email domain (gmail.com etc.), enters their email (and their name the first time) and is signed straight in as a **Requester** — no invitation, no password, no email. Next time the email alone is enough. The email is **not verified**, so anyone can act as any Requester; that's tolerable only because a Requester can do nothing beyond raising and confirming their own requests. Every other role — and a Requester who chose a password — still signs in with a password, so typing a CFO's email here gets nowhere. `/users` shows these accounts as Active, "signed up themselves". To promote one (Edit role), also press "Send set-password link" so they can sign in with a password from then on.
- **"Forgot password?"** (`/forgot-password`) emails a reset link to the same `/set-password` page, valid **1 hour**. Someone who never accepted their invitation gets the invitation again instead. An email that was never invited gets a plain "hasn't been invited" error.
- **Links survive being opened.** Opening a link only shows the form; it's used up only when the password is saved — so corporate mail scanners (which open links in emails) can't burn it before the person clicks. Each link is single-use, only its SHA-256 hash is stored, and sending a new one (resend, reset) makes every earlier unused link for that user stop working. Passwords are stored as `salt:scrypt-hash` (`src/lib/password.ts`); the session is a signed cookie (HMAC-SHA256 over `SESSION_SECRET`, 30-day expiry). Passwords are changed at `/account` (current password required).
- **Opening someone else's link while signed in** shows a warning ("This browser is signed in as X — saving the password will sign you in as Y instead") rather than silently switching accounts.
- **Onboarding never depends on email working.** The first Super Admin signs in with `SUPER_ADMIN_EMAIL` + `SUPER_ADMIN_PASSWORD` (env); that env password becomes the account's first password and stops working once it's changed at `/account`. Inviting a user, "Resend invitation" (Invited) or "Send password reset" (Active) on `/users` always shows the Super Admin the link too, so they can pass it on if the email didn't go out. "Forgot password?" never shows the link on screen — that would let anyone who knows an invited email take over the account.
- **Emailing the link** (`src/lib/mailer.ts`): Render's free web services block all outbound SMTP (ports 25/465/587) since 2025-09-26 — connections are silently dropped and time out (`ETIMEDOUT`) — so on Render email goes through **Brevo's HTTPS API** (`BREVO_API_KEY` + `MAIL_FROM`, a sender verified in Brevo; free tier 300 emails/day). Gmail SMTP (`GMAIL_USER`/`GMAIL_APP_PASSWORD`) is kept only for where SMTP is allowed (paid instance, local dev). With neither set, the link is logged to the server console. Either way the Super Admin always sees the link on screen when inviting, so a mail failure never blocks onboarding.
- **Roles** (`UserRole`: `SUPER_ADMIN`, `CEO`, `CFO`, `DEPUTY_CFO`, `FINANCIAL_CONTROLLER`, `VENDOR_ADMINISTRATOR`, `BUDGET_OWNER`, `REQUESTER`) — one per user — are picked at invite time, with what the chosen role can do shown right under the dropdown. **Edit role** on `/users` changes it later (and can hand a Budget Owner more departments); a Budget Owner who still owns a department can't be moved to another role until it's given to someone else at Cost Centres, so no department silently loses its approver. Nobody can change their own role. `/users` also shows each person's **last sign-in**.
- **Cancel invitation** removes an account that never accepted its invitation (its link stops working). Anyone who has signed in is **deactivated** instead, never deleted — their name is on requests and in the journal. Deactivation takes effect immediately — their session cookie stops authenticating on their very next request, since every request re-checks `active` in the database.
- **Who sees which requests**: a **Requester** or **Budget Owner** sees only the requests they raised, plus — as a cost centre's owner or its active delegate — that cost centre's requests (the ones they approve). Another request is "not found" for them: the list, its tab counts and filter lists, the request page, its PDF and `GET /api/requests` are all scoped (`visibleRequestsWhere` / `canViewRequest` in `src/lib/permissions.ts`). Every other role sees all requests.
- **Every page and every `/api/*` route** (`src/proxy.ts` — Next.js 16 renamed `middleware.ts` to `proxy.ts`) requires a signed-in session, except `/login` and the `/api/auth/*` endpoints it calls. `/users` and `/api/users/*` additionally require the `SUPER_ADMIN` role.
- **What this leaves out**: no server-side session revocation list (a stolen cookie is valid until it expires or the account is deactivated — there's no "log out everywhere" button), no rate limiting on login attempts (a demo-scale gap, same as everywhere else in this project), one role per user (the design's additive roles aren't modelled),  and people are linked across the schema by their (unique) name rather than a user id.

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
   - `SESSION_SECRET` — a long random string (`openssl rand -hex 32`), unique to this deploy. `SUPER_ADMIN_EMAIL` + `SUPER_ADMIN_PASSWORD` — the one real email that may bootstrap the Super Admin account, and the password it first signs in with.
   - `BREVO_API_KEY` / `MAIL_FROM` — to actually email invitations and password resets. Not `GMAIL_*`: Render's free plan blocks outbound SMTP, so Gmail SMTP times out there. Without an email backend, invites still work — the Super Admin copies the link shown on `/users` and sends it themselves.
6. Save and deploy. Render will build the project, apply Prisma migrations against the Supabase database on start, and run `next start`.

**If, after a successful deploy, the app crashes with an error like `The table 'public.payment_requests' does not exist`** — it means `DATABASE_URL` wasn't set (or pointed somewhere else) at the very first start, so migrations never ran. Check the environment variable and trigger a Manual Deploy again — `npm run start` will apply migrations on the next boot.

**If every uploaded invoice comes back with "Couldn't read the PDF's text layer (likely a scan)", even for a file that works everywhere else** — Render picked a Node.js version older than the `pdfjs-dist` library needs (≥ 22.13). Render normally reads the committed `.node-version` file automatically, but a service created before that file existed may have an explicit Node version pinned in its own settings that overrides it: check **Dashboard → your service → Settings → Environment → `NODE_VERSION`** and either remove that override or set it to match `.node-version`, then redeploy.

Render's free plan puts the app to sleep after a period of inactivity and wakes it on the next request (normal for a demo — the first request after idling will take a few seconds longer).

## Useful commands

```bash
npm run dev                  # run in development mode
npm run build                # production build
npm run start                # run the built app (also applies migrations and seeds bank export templates)
npx prisma migrate dev       # create a new migration after editing prisma/schema.prisma (local)
npx prisma migrate deploy    # apply migrations non-interactively (used on Render)
npx prisma studio            # browse/edit the DB data in a browser
npm run seed:invoices        # (re)generate the 6 test PDF invoices
npm run seed:bank-templates  # (re)seed the bank_export_templates reference rows
npm run seed:cost-centres    # (re)seed the first two cost centres (IT, Legal)
npm run seed:routing-config  # (re)seed routing_config's 15 keys + the initial config_versions row
```
