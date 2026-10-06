@AGENTS.md

# Project Rules

Stack: **Next.js 16 (App Router) + React + TypeScript**, **PostgreSQL via Prisma** (hosted on Supabase, used purely as Postgres — no Supabase SDK, Auth, RLS or Realtime), **S3-compatible object storage** via `@aws-sdk/client-s3` (Supabase Storage's S3 endpoint in production, local disk fallback for dev), deployed on **Render**.

This is a demo of `payment-request-portal-design.md` — deliberately simple, free-tier-only, no AI/OCR. See `README.md` for what's in scope per phase before assuming a missing feature is a bug.

---

## 1. Core principles (most important)

- **Do only what was asked.** No extra features, no "while I'm here" improvements, no unrequested refactoring.
- **Keep it simple.** Choose the simplest solution that works. No premature abstractions, no generic helpers "for the future", no design patterns for their own sake.
- **Minimal diff.** Change only the files and lines needed for the task. Don't reformat, rename or reorganize unrelated code.
- **No new dependencies without asking** — except to fix a genuine incompatibility/bug (e.g. swapping an unmaintained library), which should be flagged clearly, not snuck in.
- **Ask when unclear.** If the request is ambiguous or has several reasonable interpretations, ask one short question instead of guessing.
- **Don't create extra files** (README sections, docs, tests, examples, configs) unless asked.
- **Don't delete or rewrite working code** unless the task requires it.
- **Explain briefly.** After a change, summarize what was changed and why in a few lines. No long essays.
- If you notice a real bug or security issue outside the task, **mention it**, don't fix it silently.
- **Disclose simplifications in comments.** Where this demo simplifies something from the design doc (e.g. no FX conversion, no real user/role system), say so in a short comment at the point of simplification — this codebase relies on that pattern throughout (`src/lib/roles.ts`, `src/lib/paymentMeans.ts`, etc.) so a later reader can tell "simplified on purpose" from "incomplete."

---

## 2. Code style

- TypeScript everywhere. Avoid `any`; use proper types or `unknown`.
- Functional components and hooks only. No class components.
- Small, readable functions. Clear names over comments; comment only non-obvious logic (a hidden constraint, a workaround, a disclosed simplification — not what the code already says).
- Follow the existing code style, folder structure and naming in the project.
- Use `async/await`, not `.then()` chains.
- Handle errors explicitly — never swallow them silently. Where an error is expected and recoverable (e.g. a PDF with no text layer), catch it, log with `console.error`, and degrade gracefully — see the `try/catch` in `src/app/api/requests/route.ts`.
- No stray `console.log` left in committed code. `console.error` for genuine server-side failures is fine and used deliberately (e.g. `extraction failed for ...`).

---

## 3. Next.js

- Use the **App Router** (`src/app/`).
- **Server Components by default.** Add `"use client"` only when the component needs state, effects, event handlers or browser APIs — currently only `UploadForm.tsx` and `RequestDetail.tsx` do.
- Fetch data on the server (Server Components, Route Handlers) — not in `useEffect` when avoidable. Pages under `src/app/**/page.tsx` query Prisma directly.
- **This project uses Route Handlers (`src/app/api/**/route.ts`) for all mutations, not Server Actions.** Client components call them with `fetch(...)`. Keep following that pattern rather than introducing Server Actions.
- Use `next/link` for navigation and `next/font/google` for fonts (see `src/app/layout.tsx`) instead of a plain `<a>` or manual `<link>` tags. `next/image` isn't used — there are no raster images in the UI (the logo is an inline SVG component, the invoice preview is a plain `<iframe>`).
- No `loading.tsx`/`error.tsx` boundaries exist yet; errors are currently handled inline (try/catch + an `error` banner state in client components). Don't add route-level boundaries speculatively — ask first if a task seems to need one.
- Keep secrets on the server. There are no `NEXT_PUBLIC_*` variables in this project — don't introduce one without checking it's safe to expose to the browser.
- Validate user input on the server in each Route Handler (see `confirm/route.ts`, `review/route.ts`, `verify-beneficiary/route.ts` for the existing style: explicit checks + a 400/409 JSON error, no schema library). `zod` is listed in `package.json` but is not currently used anywhere — don't assume it's wired in.

---

## 4. Database & storage (Prisma + Postgres + S3) — not Supabase SDK

This project deliberately does **not** use `@supabase/ssr`, Supabase Auth, or Row Level Security. Supabase is infrastructure only: a hosted Postgres database and an S3-compatible bucket. There is no login system — the "requester", "Financial Controller" and "Vendor Administrator" roles are plain name fields with no session/auth concept (see `src/lib/roles.ts` for the one exception: a hardcoded, named Vendor Administrator allowlist).

- Use the shared Prisma client singleton from `src/lib/db.ts` (`import { prisma } from '@/lib/db'`) — never instantiate a new `PrismaClient` elsewhere.
- Use the storage adapter in `src/lib/storage.ts` (`putObject`/`getObject`) for file I/O — never talk to S3 or the filesystem directly from a route.
- Schema changes go through **Prisma migrations** (`npx prisma migrate dev` locally, `prisma/migrations/` committed), never manual edits against the database. `npm run start` runs `prisma migrate deploy` automatically before `next start`.
- `PaymentRequest.status` must only ever change through `transition()` in `src/lib/statemachine.ts` — it's the single place that both updates status and appends the matching `RequestEvent` row in one transaction. Don't update `status` directly with `prisma.paymentRequest.update(...)`.
- The `request_events` audit journal is **append-only at the database level** — a Postgres trigger (see the `append_only_events` migration) blocks `UPDATE`/`DELETE`. Don't try to "fix" a journal entry by editing it; a correction is a new event.
- Prisma's tagged-template `$executeRaw`/`$queryRaw` is used in exactly two places (`statemachine.ts`, for `SELECT ... FOR UPDATE` row locking) with Prisma's own safe interpolation — never build raw SQL by concatenating strings, and don't add more raw SQL unless Prisma's query builder genuinely can't express it.
- Check `error` from every Prisma call that can realistically fail at a boundary (file upload, confirm, review) and return a clear JSON error — see the existing Route Handlers for the pattern.

---

## 5. Render deployment

- Deployed as a **Web Service** (Node), not a static site.
  - Build command: `npm install && npm run build`
  - Start command: `npm run start` — this runs `prisma migrate deploy && npm run seed:bank-templates && next start`, so migrations and reference-data seeding happen on every boot automatically (idempotent).
- **Node version is pinned** — `.node-version` (`22.22.2`) and `package.json#engines` (`>=22.13.0`), required by `pdfjs-dist`. If Render's service settings have an explicit `NODE_VERSION` override, it takes precedence over `.node-version` — check there first if something works locally but not on Render.
- Next.js listens on Render's `PORT` automatically via `next start` — don't hardcode a port.
- All environment variables are set in the **Render dashboard**, never committed. `.env` is gitignored; `.env.example` documents the variable names (see §6).
- **`S3_*` variables are required on Render** — the free web service's disk is ephemeral and wiped on every deploy/restart, so the local-disk upload fallback (used when `S3_*` is unset) silently loses files there.
- Don't change build/start commands, the Node version, or `next.config.js`'s `serverExternalPackages` unless asked — the latter is required for `pdfjs-dist`/`@prisma/client` to resolve correctly at runtime.

---

## 6. Environment variables

```
DATABASE_URL=                 # Postgres connection string (Supabase: Transaction pooler)
S3_ENDPOINT=                  # optional — unset falls back to local disk (dev only)
S3_REGION=
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
```

No `NEXT_PUBLIC_*` variables exist in this project.

---

## 7. Security checklist

- No secrets, keys or passwords in code or git.
- Every Route Handler validates its input explicitly before touching the database.
- No raw SQL built from string concatenation of user input (the two `$executeRaw` calls use Prisma's safe tagged-template interpolation only).
- Status transitions and the audit journal only ever go through `transition()`/`appendEvent()` in `statemachine.ts` — never a direct `status` update.
- The Vendor Administrator check (`src/lib/roles.ts`) and the segregation-of-duties checks in `verify-beneficiary/route.ts` are the closest thing this demo has to access control — don't weaken them (e.g. don't let an unrecognized name verify a beneficiary) without being asked.
- There is no authentication in this demo — don't add a login system, session cookies, or RLS policies without being explicitly asked; it's a deliberate, disclosed scope cut, not an oversight.

---

## 8. Before finishing a task

- The code builds (`npm run build`) and type-checks (`npx tsc --noEmit`) with no errors.
- Only the requested change was made.
- For a change touching extraction, status transitions, or approval gating, re-run it against the files in `test-invoices/` to check for regressions before calling it done.
- A short summary of what was changed and why is given.
