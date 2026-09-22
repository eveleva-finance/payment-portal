# Payment Request Portal — Terms of Reference

**Provectus Financial Operations · September 2026**

## Scope

Build an internal payment request portal that replaces the current Google Sheet and Slack bot process as the system of record for payment requests at Provectus. The portal covers a request from the arrival of an invoice through three approval stages to an executed payment, and produces the structured payment instruction the finance team uploads to each client-bank.

Provectus employs about 400 people. Payment requests come from a stable group of roughly twenty regular requesters — department heads and their assistants — and run at roughly 300 a year across four active currencies and six payer entities.

**In scope**

- Invoice intake and extraction, and the request form built from it.
- A three-stage approval chain: budget owner, Financial Controller, CFO.
- A threshold configuration the CEO and CFO maintain without a code change.
- Standing pre-approvals (mandates) for recurring payments.
- A vendor and bank-details register with a single named administrator.
- Payment instruction assembly, per-rail validation, and batch export for client-bank upload.
- A complete audit trail, and a Google Sheet written as a read-only mirror.

**Out of scope**

- Any direct connection to a bank. The portal produces files; a person uploads them.
- Automated posting to 1C. The 1C reference codes are captured for later reconciliation.
- Bank statement import. Identifiers are issued now so it stays cheap to add later.
- Purchase orders, expense claims and payroll. This is accounts payable only.

**Why this is being built.** Today the CFO approves every payment request personally, at every amount, whether or not the spend was budgeted and whether or not anyone closer to it has looked. Invoices arrive through three disconnected channels and the Financial Controller chases the missing ones after the fact. The Google Sheet is the only status surface and the only record of what happened, and a row in it can be edited after approval without trace. The portal distributes the decision to the people with standing to make it, holds a request until its invoice is present, and makes every approval an immutable record of what the approver was shown.

This document is the specification. Section 11 lists the decisions Finance still owes, each tagged with the build phase it blocks; section 12 is the build plan and the acceptance criteria the work is measured against.

---

## 1. The decision

Build a small internal web application with a Postgres system of record, a Slack bot as the submission and notification surface, and a Google Sheet written as a read-only mirror. Approvals happen in the portal, item by item or in bulk. Every state change is written to an append-only audit table in the same database and mirrored to a Sheet tab.

The Sheet is retained as an **output**, not as a store. A payment approval system must have referential integrity, enforced state transitions, row-level access control, atomic writes under concurrent edits, and a guarantee that an approved amount cannot be changed retroactively. A spreadsheet provides none of these.

### Locked decisions

| Decision | Choice |
|---|---|
| Ownership | IT hosts and operates. The CEO and CFO own the thresholds; Finance owns budget-owner mapping and mandates. All of it is edited in the portal, with no code change to retune |
| System of record | Postgres. Google Sheet written on a short interval as a read-only mirror |
| Submission | Slack bot. The **invoice is the starting point**: it is extracted on arrival, the extraction pre-fills the request, and the requester confirms and completes it |
| Invoice gate | No request leaves `Incomplete` without an invoice, **except by the no-invoice route** (§9a): capped at `no_invoice_max_usd` (seeded $1,000), a closed list of reasons, manual entry, and a reserved CFO approval that stands in place of the document. Every use is counted and reported |
| Requester defaults | A **user defaults table** the FC maintains sets each requester's cost centre, payer entity and country. The cost centre is pre-selected on every request and overridable per request, with the override flagged to the FC |
| Recurring payments | The budget owner and CFO jointly pre-approve a **mandate** — payer entity, payee, amount, currency, periodicity. A matching draw within ±5% skips the owner stage; it still passes the FC, and still reaches the CFO for release above the threshold |
| New vendors | **One named vendor administrator** adds and amends the registry. Every addition and change is logged with the person who made it. Nobody else can create a payable bank account |
| Payment instruction | Every request carries a validated, structured payment instruction — beneficiary, account, bank codes, remittance reference — exportable as ISO 20022 `pain.001`, per-bank CSV or JSON for client-bank automation |
| Approval | Portal-first. Slack notifies with a deep link; decisions are recorded in the portal only |
| Approval chain | **Budget owner → Financial Controller → CFO**, in that order. The owner decides whether to spend, the FC checks every request without exception, the CFO releases payment above the threshold |
| CFO above the threshold | **Release, not re-approval.** The CFO sets or confirms the payment date and sees the cash impact. Full CFO approval is reserved for unbudgeted spend, Legal, mandate deviations and changed bank details |
| Thresholds | A **configuration table the CEO or CFO edits directly**. Changes take effect immediately, are logged with an author, and never re-route a request already in flight |
| Budget status | Requester declares; portal searches and suggests a match; Financial Controller confirms |
| Authentication | Cloudflare Access + Google Workspace identity |
| Invoice storage | Object storage (S3/GCS) is the system of record; scheduled job mirrors into the Google Drive hierarchy |
| Payment execution | Portal resolves a **payment means** (bank account + rail) from country, cost centre and currency, constrained to the confirmed payer entity. Payment Ops moves the request from `Payment Ready` to `Paid`; that transition writes the payment record and notifies the requester |
| Accounting | No automated push to 1C in scope. `project_1c` and `contractor_1c` are captured as reference fields for later reconciliation |
| Audit log | Postgres append-only table, mirrored to a Sheet tab |
| Hosting | Cloud-agnostic until IT confirms. Storage and identity sit behind adapters |

### The criterion for portal-first approvals

Three properties decide it, in order of weight:

1. **Bulk approval requires a table.** Approving fifteen items at once means sortable columns, filters, a running total by currency, and a selectable set. Slack renders none of this, and a `checkboxes` element caps at ten options, so a fifteen-item selection cannot be expressed in one block at all.
2. **Non-repudiation.** A decision recorded behind Cloudflare Access with a Google identity, an IP, a session and a stored snapshot of what the approver was shown is defensible. A Slack button click is a user ID and a timestamp.
3. **The approver needs context that does not fit a message.** Budget line, consumption to date, the invoice itself, the contractor's payment history, prior requests against the same line.

Slack retains submission, notification, reminders, status lookup, and escalation nudges.

---

## 2. Architecture

**Two human surfaces.**

- **Slack** — `/payment` (submit with invoice), `/payment-upload` (attach an invoice to a request stuck in `Incomplete`), `/payment-status`, the *Review and submit* DM that opens the confirmation modal, and all outbound notifications.
- **Portal**, behind Cloudflare Access — the confirmation screen with the invoice rendered beside the extracted values, the FC review desk, the approval queue with single and bulk approval, the Payment Ops queue and batch export, admin screens for the threshold configuration, budget owners and delegations, the vendor register, payment means and bank export templates, the audit browser and reports.

**One application, one database.** Inside the single deployable: the API layer; the extraction pipeline (parse, OCR, vision model); the beneficiary matcher and change detection; the payment-instruction builder and rail validator; the state machine, which is the only writer of `requests.status`; the stage engine that advances the chain and evaluates the stage-3 triggers; the payment-means resolver; the budget matcher; the FX snapshot service; the notification dispatcher reading its outbox; and an in-process job runner handling extraction, SLA timeouts, invoice reminders, Sheet and Drive mirrors, digests and batch export.

**What it talks to.**

| Dependency | Direction | Purpose |
|---|---|---|
| Postgres | read/write | System of record and audit |
| Object storage (S3/GCS) | read/write | Invoice files and generated export files |
| Extraction model endpoint | outbound | Reads invoice files, returns structured fields |
| Slack | both | Submission events in, notifications out |
| Google Sheets + Drive | write | Mirrors, never read back as authoritative |
| FX rate source | outbound, scheduled | Daily rates into `fx_rates` for `amount_usd` |
| Prophix | read, scheduled | Budget-line import |
| 1C | none yet | `project_1c` and `contractor_1c` held for later reconciliation |

There is **no direct client-bank connection**. The portal produces batch files; Payment Ops downloads and uploads them. Dialling a bank directly would need stored payment credentials, a signing mandate per entity and a security review of a different order, across six banking relationships, to remove one file upload per payment run.

At roughly 300 requests a year and about twenty regular requesters this is a low-traffic application. A single deployable with an in-process job runner and a Postgres-backed outbox is the correct size. Microservices, message brokers and a separate cache are not.

### Deployment requirements to hand to IT

A container runtime; managed Postgres with point-in-time recovery; an object store with versioning and object lock; outbound HTTPS to `slack.com`, Google APIs, the FX source and the extraction model endpoint; a hostname behind Cloudflare Access. If §11 item 17 rules out sending invoice images to a hosted model, the extraction endpoint becomes a self-hosted OCR and vision container, which changes the compute requirement and nothing else in this design. On AWS that is App Runner or ECS Fargate + RDS Postgres + S3; on GCP, Cloud Run + Cloud SQL + GCS. Application code depends on neither: object storage sits behind a single adapter interface, and nothing else is provider-specific.

### Identity

Cloudflare Access is the only path to the portal and passes a verified Google Workspace email in the `Cf-Access-Jwt-Assertion` header. The application verifies the JWT signature against Cloudflare's JWKS on every request, never trusting a plain header, and maps the email to a row in `users`. Roles live in the portal: Cloudflare answers *may this person reach the portal*, the portal answers *what may they do*.

`users` carries `email`, `slack_user_id` and `department_id`, so a Slack submission and a portal approval resolve to the same person. Their working defaults — cost centre, payer entity, country — live in `user_defaults` (§3), which the FC maintains and the submission form reads. A user with no Slack ID cannot submit; a user with no email cannot approve.

**Roles:** `requester`, `budget_owner`, `financial_controller`, `cfo`, `deputy_cfo`, `ceo`, `payment_ops`, `vendor_admin`, `admin`, `viewer`. Roles are additive, with two exclusions the portal enforces at assignment: `vendor_admin` cannot be held with `payment_ops`, `cfo` or any `budget_owner_scope` row; and `payment_ops` cannot be held with `budget_owner`. Budget-owner authority is scoped through `budget_owner_scope`, which grants approval rights over named cost centres rather than globally. `ceo` and `cfo` are the only roles that may write `routing_config`.

---

## 3. Data model

Table and column names below are the contract between this document and the build session. A rename is a change to this document.

### Core

**`requests`** — one row per payment request, mutable only through the state machine.

| Column | Type | Note |
|---|---|---|
| `id` | uuid pk | Cross-system reference |
| `number` | int unique | Human-facing; sequence continues from the highest number in the migrated Sheet |
| `requester_id` | fk users | From Slack identity |
| `on_behalf_of_id` | fk users null | Assistant submitting for a department head |
| `status` | enum | Only the state machine writes this |
| `urgency` | enum | `normal` / `blocker`. Two values, because urgency changes only SLA length and a middle value that shortens nothing has no meaning |
| `amount` | numeric(18,2) null | Null until extraction; non-null from `Owner Approval` onward |
| `currency` | char(3) null | UAH, USD, PLN, EUR, CAD, RUB |
| `amount_usd` | numeric(18,2) null | The value every threshold compares against. Computed at extraction and **recomputed whenever amount or currency changes**, including at requester confirmation and FC review, so a corrected amount routes on its corrected USD equivalent |
| `fx_rate`, `fx_rate_date`, `fx_source` | numeric, date, text, all null | Rate used, for audit; written with each `amount_usd` computation |
| `budgeted_declared` | bool null | Requester's declaration; non-null from `Owner Approval` onward |
| `budget_line_id` | fk budget_lines null | Suggested by the matcher, set by the FC |
| `budget_match_confidence` | numeric null | 0–1 |
| `budgeted_confirmed` | bool null | FC's confirmation; null until reviewed |
| `cost_centre_id` | fk cost_centres null | Non-null from `Owner Approval` or `FC Review` onward |
| `dds_line_id` | fk dds_lines null | |
| `no_invoice` | bool, default false | Set by the no-invoice route (§9a). A reserved stage-3 trigger |
| `no_invoice_reason_id` | fk no_invoice_reasons null | Required when `no_invoice` |
| `mandate_shadow` | bool, default false | A no-invoice request whose contractor has an active mandate covering the period. Flagged to the FC and the CFO against that period's draw status |
| `no_invoice_note` | text null | Required when the chosen reason carries `requires_note`; on the seeded list that is "Other" alone |
| `cost_centre_source` | enum | `default` (the requester accepted their `user_defaults` value), `requester_override`, `no_default` (the requester has no defaults row), `fc_recode` (the FC changed it at the desk). Four values because a two-valued flag reads as "the requester accepted their default" in three cases where they did not |
| `mandate_id` | fk payment_mandates null | Candidate mandate found at extraction |
| `mandate_state` | enum | `none` / `matched` / `deviated`. Set at extraction, re-evaluated on any change to amount, currency, payer entity or beneficiary |
| `mandate_variance_pct` | numeric null | Signed variance against the mandate amount |
| `mandate_deviation_reasons` | text[] null | Which tests failed: `amount`, `payer_entity`, `beneficiary`, `currency`, `draw_exhausted`, `suspended` |
| `contractor_id` | fk contractors null | |
| `contractor_freetext` | text null | Used when no registry match |
| `project_id` | fk projects null | |
| `project_1c`, `contractor_1c` | text null | Reference for reconciliation; auto-mapped from `project_id` and `contractor_id` through the `code_1c` column on `projects` and `contractors`, overridable at the FC desk |
| `country_id` | fk countries null | Requesting country; drives payment-means resolution |
| `payer_entity_id` | fk payer_entities null | Extracted from the invoice's bill-to, falling back to the requester's entity; confirmed by the FC |
| `beneficiary_id` | fk beneficiaries null | Bank details the payment will use |
| `beneficiary_status` | enum null | `matched` / `new` / `pending_verification` / `changed` / `mismatch` — see §6a |
| `invoice_description` | text null | *What for*, extracted from the invoice and editable by the requester |
| `business_need` | text null | The requester's own justification. Non-null from `Owner Approval` or `FC Review` onward, never extracted |
| `pay_before` | date null | |
| `finance_assignee_id` | fk users null | Finance team member handling the request (the Sheet's *Finance Dept assignee*). Assigned at the FC desk, by round-robin or by claim |
| `payment_means_id` | fk payment_means null | Resolved on entry to `Payment Ready`; FC may override |
| `payment_means_override_reason` | text null | Required when overridden |
| `expected_payment_date` | date null | First cycle date after approval clearing the means' cutoff |
| `cfo_payment_date` | date null | Set when the CFO moves a release to a different date. Once set it wins over `expected_payment_date` and survives every recalculation |
| `cfo_payment_date_reason` | text null | Required with it |
| `config_version_id` | fk config_versions null | Stamped at requester confirmation; every stage reads this snapshot. Null before confirmation |
| `owner_unmapped` | bool | Set at confirmation when the cost centre has no `budget_owner_scope` row |
| `owner_approved_by`, `owner_approved_at` | fk users, timestamptz, null | Stage 1 |
| `fc_checked_by`, `fc_checked_at` | fk users, timestamptz, null | Stage 2 |
| `cfo_mode` | enum null | `release` or `approval`, set on entry to `CFO Decision` |
| `cfo_trigger` | text null | The `stage_triggers.key` that decided the mode |
| `cfo_triggers_matched` | text[] null | Every trigger key that matched, so the approval screen can show all the reasons rather than one |
| `cfo_decided_by`, `cfo_decided_at` | fk users, timestamptz, null | Stage 3 |
| `stage_started_at` | timestamptz null | Reset on every stage change. Escalation does not reset it, so elapsed time at a stage stays derivable |
| `escalation_step` | smallint | 0, 1 or 2. Which escalation rung has fired at this stage; reset with `stage_started_at` |
| `stage_sla_hours` | smallint null | From the config snapshot for the current stage |
| `sla_paused_at` | timestamptz null | Set while awaiting a requester's answer |
| `sla_paused_seconds` | int | Accumulated pause, deducted from elapsed time |
| `escalated_at`, `escalation_reason` | timestamptz, text, null | Escalation is a flag, not a state |
| `assigned_approver_id` | fk users null | Current holder of the current stage |
| `delegated_from_id` | fk users null | Original owner when reassigned to a delegate |
| `amount_paid` | numeric(18,2) | Running total across `payments`; 0 until first payment |
| `corrects_request_id` | fk requests null | Set on a refund or correcting request, pointing at the original |
| `paid_at` | timestamptz null | Set when status reaches `Paid` |
| `hold_reason` | text null | Required when status = `on_hold` |
| `created_at`, `updated_at` | timestamptz | |

Nine columns — `amount`, `currency`, `amount_usd`, `country_id`, `cost_centre_id`, `pay_before`, `business_need`, `budgeted_declared`, `beneficiary_status` — are nullable in the schema and required by the state machine on **both** edges out of `Awaiting Confirmation`: the owner path and the mandate path alike, since a mandate draw is not exempt from being a complete request. A database `CHECK` on status plus column holds the invariant. A request in `Incomplete`, `Extracting` or `Awaiting Confirmation` has no such requirement.

**`request_field_provenance`** — one row per pre-filled field per request: `request_id` fk, `request_invoice_id` fk, `field_name`, `extracted_value`, `extraction_confidence`, `final_value`, `changed_by_requester` bool, `changed_by_fc` bool. This is what makes extraction improvable: the fields requesters correct most often are the extraction rules that need work, and a field a human never touches is one that can eventually be trusted without review.

**`payments`** — one row per bank execution against a request. `request_id`, `amount`, `currency`, `payment_means_id`, `bank_reference`, `executed_on`, `recorded_by`, `recorded_at`. Instalments produce several rows; `requests.amount_paid` is their sum, maintained in the same transaction.

**`request_events`** — append-only. A trigger raises on `UPDATE` and `DELETE`, and the application database role is granted `INSERT, SELECT` only.

| Column | Note |
|---|---|
| `id` bigserial, `request_id` fk | |
| `seq` int | Per-request monotonic ordinal |
| `event_type` | `created`, `status_changed`, `field_changed`, `approved`, `rejected`, `returned`, `info_requested`, `escalated`, `approval_voided`, `invoice_attached`, `extraction_completed`, `beneficiary_registered`, `beneficiary_verified`, `payment_instruction_built`, `payment_recorded`, `batch_exported`, `no_invoice_route_taken`, `payment_date_changed`, `notification_sent`, `comment`, `override` (payment-means and re-export overrides only) |
| `from_value`, `to_value` jsonb | |
| `actor_id` fk users null | Null = system |
| `actor_role` | Role exercised for this action |
| `source` | `slack`, `portal`, `system`, `job` |
| `ip`, `user_agent` | Portal actions |
| `config_version_id` fk null | The threshold set in force for this decision |
| `stage` | `owner` / `fc` / `cfo`, on stage events |
| `bulk_action_id` uuid null | Shared by every event from one bulk approval |
| `decision_snapshot` jsonb | What the approver was shown: amount, currency, USD equivalent, budget line and balance, invoice present, beneficiary status, mandate state, and the thresholds in force |
| `occurred_at` timestamptz | |

`decision_snapshot` is why the audit trail belongs in a database. Reconstructing why a request went to the CFO for release rather than approval, six months later, requires the thresholds as they stood that day.

**`request_invoices`** — many documents per request. `document_kind` (`invoice` / `substitute` / `late_invoice`) is what the §4 gate reads: it is satisfied by an `invoice` row or by `no_invoice = true`. A `substitute` row is the document a no-invoice reason required; a `late_invoice` row is one that turned up afterwards and is kept for the file. `request_id` fk, `object_key`, `sha256`, `bytes`, `mime`, `page_count`, `uploaded_by`, `uploaded_at`, `source` (`slack` / `portal` / `email` / `drive_link`), `detached_at`, `detached_by` (a detached document stops counting), `invoice_number`, `invoice_date`, `due_date`, `vendor_name`, `vendor_tax_id`, `net_amount`, `vat_amount`, `gross_amount`, `invoice_currency`, `extraction_json`, `extraction_model`, `extraction_status` (`pending` / `succeeded` / `partial` / `failed`), `extracted_at`, `drive_file_id`, `drive_synced_at`. The extracted scalars are promoted out of `extraction_json` because duplicate detection and remittance references query them. Content-addressed by hash, so a re-upload of the same file is detected rather than duplicated — and so the same invoice submitted twice against two requests is caught as a duplicate-payment risk.

**`beneficiaries`** — the payee registry, one row per set of bank details. `contractor_id`, `legal_name`, `country_id`, `account_number`, `iban`, `swift_bic`, `local_bank_code` (sort code / ABA / MFO / SWIFT-less local rails), `bank_name`, `bank_address`, `beneficiary_address`, `tax_id`, `currency`, `verified_by`, `verified_at`, `verification_method`, `active`, `superseded_by_id`. Bank details are never edited in place: a change writes a new row, marks the old one superseded, and requires a second person's verification before use.

**`payment_instructions`** — built on entry to `Payment Ready`, holding a **snapshot** of everything the bank needs, so a later edit to a beneficiary cannot alter an instruction already issued. One *active* row per request, enforced by a partial unique index on `request_id where superseded_at is null`: a void before export supersedes the current row rather than deleting it, and a re-approval builds a new one. An instruction becomes immutable the moment `exported_at` is set, and from then on nothing supersedes it.

| Column | Note |
|---|---|
| `request_id` fk, `payment_means_id` fk | |
| `debtor_entity_id`, `debtor_account`, `debtor_iban`, `debtor_bic` | From the resolved payment means |
| `creditor_name`, `creditor_address`, `creditor_account`, `creditor_iban`, `creditor_bic`, `creditor_local_code`, `creditor_bank_name` | Snapshot from `beneficiaries` |
| `amount`, `currency`, `requested_execution_date` | |
| `remittance_reference` | Structured: request number plus invoice number. Capped at 35 characters (ISO 20022 `Max35Text`); when the invoice number alone would overflow, the request number is sent on its own and the full invoice number goes in `remittance_text`, so the reference never arrives silently mangled |
| `remittance_text` | Unstructured narrative, length-capped per rail |
| `charge_bearer` | ISO 20022 `ChargeBearerType1Code`: `DEBT`, `CRED`, `SHAR`, `SLEV`. A CSV export for a bank that speaks MT-era codes maps `DEBT` → `OUR` and `CRED` → `BEN` in its template |
| `settlement_method` | `ach` / `fedwire` / `sepa_sct` / `sepa_inst`. Distinguishes rails a bank treats separately within one `rail` value. Required on US local and SEPA instructions, null elsewhere. Ukrainian and Polish local rails each have one settlement method, so they need no value; adding one is a new enum member and a new validation row |
| `purpose_code`, `category_purpose` | ISO external code lists; required by some jurisdictions |
| `rail` | `wire` / `sepa` / `local` / `card` |
| `validation_status`, `validation_errors` jsonb | See §6a |
| `end_to_end_id` | Unique per instruction, ≤ 35 characters; the key a bank statement echoes back |
| `exported_at`, `export_batch_id`, `export_format` | Null until exported |
| `superseded_at`, `superseded_reason` | Set when a pre-export void discards this instruction |

**`bank_export_templates`** — one row per `payer_entity_id` × bank × format: `format` (`pain001` / `csv` / `json`), `column_spec` jsonb (ordered column list with source field, transform and length cap), `charge_bearer_map` jsonb, `encoding`, `delimiter`, `date_format`, `decimal_separator`, `active`. Adding a bank is a config row.

**`payment_batches`** — one row per export to a bank. `payer_entity_id`, `currency`, `rail`, `format`, `instruction_count`, `control_sum`, `file_object_key`, `message_id`, `created_by`, `created_at`, `acknowledged_at`. Control sum and count are what a bank operator reconciles against before releasing a batch.

### Configuration

**`routing_config`** — the threshold table, editable by the CEO and the CFO and by nobody else. One row per key per scope.

| Column | Note |
|---|---|
| `key` | See the seeded set below |
| `scope` | `global`, `payer_entity`, or `cost_centre` |
| `scope_id` | Null for `global` |
| `value` jsonb | A number, a list, or a boolean, typed per key |
| `updated_by`, `updated_at` | |

Resolution is most-specific-wins: cost centre, then payer entity, then global. Every key has a global row; a key whose global row holds null is switched off, and a key with no global row at all is a configuration error the portal refuses to save.

**Seeded keys.**

| Key | Type | Seeded | Meaning |
|---|---|---|---|
| `cfo_release_threshold_usd` | number | 10,000 | At or above this, the CFO releases the payment |
| `cfo_approval_threshold_usd` | number or null | null | At or above this, the CFO approves rather than releases. A null value means the trigger never fires |
| `cfo_approval_categories` | list | `[Legal]` | Cost centres always requiring CFO approval |
| `cfo_release_categories` | list | `[]` | Cost centres always requiring CFO release, at any amount |
| `owner_sla_hours` | number | 24 | |
| `fc_sla_hours` | number | 24 | |
| `cfo_release_sla_hours` | number | 24 | |
| `cfo_approval_sla_hours` | number | 48 | |
| `blocker_sla_hours` | number | 4 | Overrides every stage SLA when urgency is `blocker` |
| `mandate_default_tolerance_pct` | number | 5 | |
| `mandate_max_duration_months` | number | 12 | Longest a mandate may run before re-approval |
| `vendor_two_verifier_threshold_usd` | number | 10,000 | Above this, a new beneficiary needs a second verifier and a callback |
| `no_invoice_max_usd` | number | 1,000 | Hard ceiling on the no-invoice route. Above it the route is unavailable |
| `invoice_reminder_hours` | list | `[24, 48]` | |
| `invoice_autocancel_days` | number | 14 | |

**`config_versions`** — one row per committed change set: `version_no`, `changed_by`, `changed_at`, `reason` (required), `diff` jsonb. Append-only. Every request stamps the version in force when its requester confirmed it.

**`stage_triggers`** — the nine rows in §5: `key` (stable, referenced by `requests.cfo_trigger`), `condition`, `mode` (`approval` / `release`), `config_key`, `eval_order`, `reserved` bool, `enabled` bool, `updated_by`, `updated_at`. The CEO and CFO edit the non-reserved rows alongside the thresholds; reserved rows are read-only in every role.

**Changes take effect immediately on one edit**, by either the CEO or the CFO, with no second signature. Four things make that safe enough to be worth its speed:

1. **A reason is mandatory**, and the change is refused without one.
2. **Requests in flight keep their config version.** A threshold raised at noon cannot pull that morning's requests out of the CFO's queue.
3. **Every change notifies the other of the two, plus the FC, immediately**, with the old and new values side by side — so a change nobody expected is visible within minutes rather than at the next audit.
4. **`config_versions` is append-only**, and the approval screen shows which version a decision was taken under.

A second signature adds nothing these four controls do not already give: the CEO and CFO are the two people who would sign, the change is visible to both the moment it lands, and nothing already decided moves.

**`payment_mandates`** — a CFO pre-approval standing over many payments. This replaces recurrence heuristics entirely: the question "may this payment go through without review" is answered by a decision the CFO actually made, not by a pattern inferred from history.

| Column | Note |
|---|---|
| `id`, `name` | e.g. "Kyiv office rent — 2026" |
| `payer_entity_id` | The bill-to party. Exact match required |
| *(unique constraint)* | At most one `active` mandate per `(contractor_id, currency)` with overlapping validity |
| `contractor_id`, `beneficiary_id` | The payee and the bank details. Exact match required |
| `amount`, `currency` | The approved amount. Currency is an exact match; amount is matched within tolerance |
| `tolerance_pct` | Default 5. Applied to `amount`, never to the last payment — see below |
| `periodicity` | `monthly` / `quarterly` / `semiannual` / `annual` / `one_off_schedule` |
| `max_draws_per_period` | Default 1. A second invoice inside the same period deviates |
| `cost_centre_id`, `dds_line_id`, `budget_line_id` | Fixed at approval |
| `valid_from`, `valid_to` | `valid_to` is mandatory. A mandate without an end date is a standing instruction nobody revisits |
| `owner_approved_by`, `owner_approved_at` | The budget owner's signature. A mandate carries it so its draws do not need one |
| `cfo_approved_by`, `cfo_approved_at` | The CFO's signature. Both are required before `status` may become `active` |
| `approval_evidence` | The contract or schedule the approval rests on |
| `status` | `active` / `expired` / `suspended` / `superseded` |
| `superseded_by_id` | Set when a re-approval replaces it |

**Tolerance is measured against the mandate amount, never against the last payment.** A 4% rise each period would otherwise never breach a 5% band while compounding without limit; anchored to the mandate, the second such rise is +8.2% and reaches the CFO. Cumulative drift is visible on the mandate screen as actual-versus-approved per period.

**`mandate_draws`** — `mandate_id`, `request_id`, `period_key`, `draw_seq`, `amount`, `variance_pct`, `outcome` (`within_tolerance` / `deviated`), `claimed_at`, `released_at`, `release_reason`. Unique on `(mandate_id, period_key, draw_seq)` with a check that `draw_seq ≤ max_draws_per_period`. Released rows do not count against the period. This is what stops the same month being paid twice.

**`mandate_instalments`** — for `one_off_schedule` mandates: `mandate_id`, `due_date`, `amount`, `tolerance_pct`, `drawn_by_request_id`.

**`beneficiary_registrations`** — one row per addition or amendment made by the Vendor Administrator. See §6b.

| Column | Note |
|---|---|
| `contractor_id`, `beneficiary_id` | The vendor, and the beneficiary row this registration produced |
| `supersedes_beneficiary_id` | Set on an amendment, null on a first registration |
| `registered_by` fk users | The Vendor Administrator, or the activated deputy |
| `entered_payload` jsonb | Exactly what the administrator typed, kept even after later amendment |
| `evidence_object_key`, `evidence_type` | Mandatory. `contract` / `bank_letter` / `vendor_form` / `statement_header` |
| `document_match_result` jsonb | Per field: `administrator_typed`, `evidence_extracted`, `invoice_extracted`, `agree` bool |
| `watchlist_jurisdiction` bool | Raises the verification band |
| `verified_by`, `second_verifier_id`, `verified_at` | The second verifier is required above `vendor_two_verifier_threshold_usd` |
| `callback_by`, `callback_number`, `callback_number_source`, `callback_at` | Required in the top band. The source names where the number came from — never the invoice |
| `status`, `rejection_reason` | `pending_verification` / `verified` / `rejected` |
| `created_at` | |

**`vendor_admin_assignments`** — who holds the Vendor Administrator role and who deputises: `user_id`, `is_deputy`, `activated_by`, `starts_on`, `ends_on`. The portal refuses an assignment to anyone holding `payment_ops`, `cfo`, or a `budget_owner_scope` row.

**`no_invoice_reasons`** — the closed list in §9a: `code`, `label`, `requires_document` bool, `document_hint`, `requires_note` bool, `active`, `sort_order`. Finance maintains it; a reason is retired by clearing `active`, never deleted, so historical requests keep their reason.

**`user_defaults`** — one row per portal user, maintained by the Financial Controller with `admin` as fallback. `user_id`, `default_cost_centre_id`, `default_payer_entity_id`, `default_country_id`, `updated_by`, `updated_at`. A user with no row gets no pre-selection and types the cost centre themselves; the FC desk lists those users as a gap to close.

**`extraction_templates`** — per-vendor extraction hints keyed by `contractor_id` or an invoice fingerprint (issuer tax ID, layout hash): field coordinates, date and number formats, expected currency. A recurring vendor's second invoice extracts better than its first, and these rows are how that improvement is retained.

The only exemption table is `no_invoice_reasons`, and it exempts a request from having an invoice, never from the chain: every reason routes to the CFO.

**`budget_lines`** — cost centre × DDS line × entity × period, with `budget_amount`, `currency`, `owner_id`. Seeded and refreshed from a scheduled Prophix export. The portal computes consumption from its own approved requests and never writes to Prophix. `budget_lines.owner_id` is informational; **`budget_owner_scope` is the authority the router reads.** Where the two disagree the request routes by scope, and the divergence is surfaced on the admin screen.

**`delegations`** — `from_user_id`, `to_user_id`, `cost_centre_id` (nullable = every cost centre in the delegator's scope), `starts_on`, `ends_on`, `created_by`. Delegating a subset of cost centres writes one row per cost centre. Active delegations redirect routing and populate `requests.delegated_from_id`.

**`payment_means`** — `payer_entity_id`, `country_id`, `currency`, `cost_centre_id` (nullable), `bank_account_label`, `rail` (`wire` / `sepa` / `local` / `card`), `cutoff_days`, `priority`, `active`. First match by priority wins.

**`contractor_events`** — append-only, mirroring `request_events`: `contractor_id`, `seq`, `event_type`, `from_value`, `to_value` jsonb, `actor_id`, `actor_role`, `source`, `ip`, `user_agent`, `related_request_id`, `occurred_at`. Same trigger and same grants as `request_events`.

**`budget_owner_scope`** — `user_id`, `cost_centre_id`, `payer_entity_id` (nullable = every entity), `granted_by`, `granted_at`, `revoked_at`. The authority the chain reads when assigning `Owner Approval`.

Also: `users` (`email`, `slack_user_id`, `department_id`; working defaults live in `user_defaults`), `departments`, `contractor_payment_history` (a materialised view of prior `Paid` requests per contractor × beneficiary × cost centre, behind the approver's "last five requests" panel), `cost_centres`, `dds_lines`, `countries`, `payer_entities`, `contractors`, `projects`, `payment_calendar`, `notification_templates`, `notification_outbox`, `user_notification_prefs`, `fx_rates`.

Every config table is versioned rather than overwritten. An approval made under last quarter's thresholds must remain explicable.

---

## 4. Request lifecycle

Thirteen states.

**Migrating the Sheet's status values.** The existing `Requests_list` tab carries its own status vocabulary. Historical rows map as follows:

| Sheet status | Portal status |
|---|---|
| `Draft` | `Awaiting Confirmation` |
| `Incomplete` | `Incomplete` — which now means: no document yet, and no no-invoice reason chosen |
| `Pending Review` | `FC Review` |
| `Ready for CFO approval` | `CFO Decision`, mode `approval` |
| `Auto-Approved` | `Approved` |
| `Escalated` | `FC Review`, with `escalated_at` set — a stalled review rather than a CFO decision |
| `Queued for Payment` | `Payment Ready` |
| `Approved`, `Rejected`, `Paid`, `Partially Paid`, `On hold`, `Cancelled` | Same names, same meaning |

The transition table is the specification. It is exhaustive: a transition absent from this table is rejected by `transition()`.

| From | To | Triggered by | Condition |
|---|---|---|---|
| *(none)* | `Extracting` | Slack submission with a file | — |
| *(none)* | `Incomplete` | Slack submission without a file | — |
| `Incomplete` | `Extracting` | Requester | Invoice uploaded |
| `Incomplete` | `Extracting` | Requester | **No-invoice route**: `amount_usd` at or below `no_invoice_max_usd`, reason chosen from `no_invoice_reasons`, its required document attached and its required note supplied |
| `Incomplete` | `Cancelled` | Requester, FC, or reminder job | Job cancels at 14 days with no invoice |
| `Extracting` | `Awaiting Confirmation` | Extraction job | Any outcome except a file classified as not a payment document. A no-invoice request always passes, with or without a substitute document |
| `Extracting` | `Incomplete` | Extraction job | File classified as not a payment document; invoice detached |
| `Extracting` | `Cancelled` | Requester or FC | Submitted in error, or extraction stalled |
| `Awaiting Confirmation` | `Owner Approval` | Requester | Draft confirmed and complete, `mandate_state ≠ matched`, and a budget owner is mapped |
| `Awaiting Confirmation` | `FC Review` | Requester | Draft confirmed and complete, and either `mandate_state = matched` (the mandate carries the owner's approval) or `owner_unmapped` |
| `Awaiting Confirmation` | `Incomplete` | Requester | Requester detached the document, or withdrew the no-invoice reason |
| `Awaiting Confirmation` | `Cancelled` | Requester or FC | — |
| `Owner Approval` | `FC Review` | Budget owner or delegate | Approved |
| `Owner Approval` | `Rejected` | Budget owner or delegate | Reason required |
| `Owner Approval` | `Awaiting Confirmation` | Budget owner | Returned to the requester; reason required |
| `Owner Approval` | `Cancelled` | Requester or FC | — |
| `FC Review` | `Approved` | FC | Checks pass and no stage-3 trigger applies |
| `FC Review` | `CFO Decision` | FC | Checks pass and a stage-3 trigger applies |
| `FC Review` | `Owner Approval` | FC | Re-coded to a different cost centre — the new owner approves; reason required |
| `FC Review` | `Awaiting Confirmation` | FC | Returned to the requester; reason required |
| `FC Review` | `Incomplete` | FC | Invoice, substitute document or no-invoice reason rejected as unusable; reason required |
| `FC Review` | `Cancelled` | FC or requester | — |
| `CFO Decision` | `Approved` | CFO or Deputy CFO | Released, or approved in `approval` mode |
| `CFO Decision` | `Rejected` | CFO or Deputy CFO | `approval` mode only; reason required |
| `CFO Decision` | `FC Review` | CFO or Deputy CFO | Returned to the FC; reason required |
| `CFO Decision` | `Cancelled` | FC or requester | — |
| `Approved` | `Payment Ready` | System | Beneficiary verified, payment means resolved, payment instruction built and valid |
| `Approved` | `Awaiting Confirmation` | System | Financial field changed — every completed stage is voided |
| `Approved` | `Cancelled` | FC or requester | Reason required |
| `Payment Ready` | `Paid` | Payment Ops | Full amount recorded |
| `Payment Ready` | `Partially Paid` | Payment Ops | Instalment recorded |
| `Payment Ready` | `On Hold` | Payment Ops or FC | Reason required |
| `Payment Ready` | `Awaiting Confirmation` | FC | Error found before execution; voids every stage and supersedes the instruction. Requires the active instruction's `exported_at IS NULL` and `amount_paid = 0` |
| `Payment Ready` | `Cancelled` | FC | Same two guards |
| `Partially Paid` | `Partially Paid` | Payment Ops | A further instalment recorded, `amount_paid` still below `amount` |
| `Partially Paid` | `Paid` | Payment Ops | `amount_paid` = `amount` |
| `Partially Paid` | `On Hold` | Payment Ops or FC | Reason required |
| `On Hold` | `Payment Ready` | Payment Ops or FC | Hold cleared; payment instruction re-validated |
| `On Hold` | `Partially Paid` | Payment Ops | Hold cleared with part paid |
| `On Hold` | `Awaiting Confirmation` | FC | Error found while held; voids every stage. Same two guards |
| `On Hold` | `Cancelled` | FC | — |

`Paid`, `Rejected` and `Cancelled` are terminal.

**The chain is sequential and nothing skips a stage in the middle.** A mandate draw enters at `FC Review` because the mandate already carries the budget owner's and the CFO's signatures — it does not enter at `Approved`. Every request in the system passes the Financial Controller.

**Escalation is a flag, not a state.** A breach at any of three stages would otherwise need three states. Instead the escalation job reassigns within the current stage — to the delegate, then to the stage's escalation target — and stamps `escalated_at` and `escalation_reason` on the request. The chain continues from where it stands, and the queues filter on the flag.

The happy path in words, since the table above is the authority and a drawing adds nothing it does not already say:

**Submitted with an invoice** → `Extracting` → `Awaiting Confirmation` → `Owner Approval` → `FC Review` → `CFO Decision` where a trigger applies → `Approved` → `Payment Ready` → `Paid`.

**A mandate draw** skips `Owner Approval` and enters at `FC Review`, then follows the same path.

**Submitted without an invoice** → `Incomplete`, where it stays until either the requester uploads one — in the portal, or with `/payment-upload` — or takes the no-invoice route (§9a). Both join the path above at `Extracting`; the no-invoice route then ends at `CFO Decision` in approval mode, every time.

**The two off-ramps** are `Rejected`, set at `Owner Approval` or at `CFO Decision` in approval mode, and `Cancelled`, reachable from every state before money moves — including `Extracting`. Once any amount is paid or an instruction is exported, the exit is a correcting request rather than a cancellation. **The one detour** is `On Hold`, when Payment Ops cannot execute.

**A request that cannot yet proceed is not the same as `On Hold`.** `On Hold` is a state Payment Ops or the FC sets on a payment they cannot execute, with a mandatory reason. A request waiting on beneficiary verification, on a payment means that did not resolve, or on an instruction that failed validation simply stays in `Approved` — it is blocked by an unmet transition condition, appears in the FC's blocked list with the reason, and needs no state of its own.

**Rules the state machine enforces in code:**

- A single `transition(request, to_state, actor, reason)` function is the only writer of `requests.status`. Every other path is a defect.
- Each transition writes a `request_events` row in the same database transaction. An event that failed to write means the transition did not happen.
- **A request leaves `Incomplete` in exactly two ways: an invoice is uploaded, or the no-invoice route is taken.** There is no category exemption and no silent bypass. The no-invoice route is a transition in the table with its own preconditions, and it forces a CFO approval through a reserved trigger.
- No transition to `Payment Ready` without a payment instruction that passes validation for its rail.
- **Every request passes `FC Review`.** There is no path from `Awaiting Confirmation` or `Owner Approval` to `Approved`. A budget owner's signature authorises the spend; it does not authorise the payment.
- **`beneficiary_status` gates the chain and the payment differently.** `changed` and `mismatch` are fraud signals on an established vendor: they force `CFO Decision` in `approval` mode through a reserved `stage_triggers` row, which cannot be disabled or re-moded by anyone. `new` is not a fraud signal, it is a first payment, and it blocks only entry to `Payment Ready`, which requires a verified beneficiary in every case — including under a mandate.
- `Approved` is immutable in its financial fields. Changing amount, currency, contractor, cost centre, payer entity or beneficiary after approval voids **every completed stage**, returns the request to `Awaiting Confirmation`, and records an `approval_voided` event naming the stages discarded. A changed amount is a different request, and the owner who approved the first one did not approve the second.
- `Rejected`, `On Hold` and every return require a reason. *Request information* posts a question to the requester over Slack and leaves the request in its current stage with that stage's SLA clock paused.
- There is no separate override mechanism. Every backward move is an ordinary row in the table with a named actor and a mandatory reason. Nothing re-enters `Approved` or `Paid` from a later state: approvals are undone only by voiding the whole chain, and `Paid` is terminal. A state machine with a privileged bypass is a state machine with no guarantees.
- **A payment already executed is corrected by a new request, not by editing the old one.** `payments` rows are never deleted or amended. An overpayment or a payment to the wrong beneficiary is handled by a refund request raised against the same contractor, linked to the original through `corrects_request_id`, and the original stays `Paid` with its history intact.

---

## 5. The approval chain

Approval is a sequence of three stages, not a choice between approvers. The configuration table decides whether a stage applies to a given request; nothing decides who a request is "routed to" instead of someone else.

| Stage | Who | What they decide | Skipped when |
|---|---|---|---|
| **1 · Owner Approval** | The budget owner for the confirmed cost centre, or an active delegate | Whether Provectus wants to spend this money | A mandate draw — the mandate already carries this signature |
| **2 · FC Review** | Financial Controller | Coding, budget line, contractor, payer entity, beneficiary, invoice, payment instruction | Never |
| **3 · CFO Decision** | CFO, or Deputy CFO | **Release**: payment timing and cash impact. **Approval**: the payment itself | No stage-3 trigger applies |

**The CFO's default role above the threshold is release, not re-approval.** The amount has already been approved by the person who owns the budget and checked by the FC; what the CFO adds at that size is a view of when the money leaves and what else leaves that week. Release is one click per request and bulk-releasable by payment date. Re-approving an amount two people have already agreed would be ceremony.

**Full CFO approval is reserved for the cases where nobody else has decided**, or where the earlier decisions are not trustworthy: unbudgeted spend, Legal, a mandate deviation, changed or mismatched bank details, and a cost centre with no mapped budget owner. Approval supersedes release when both apply.

### Stage 3 triggers

`stage_triggers` is a small table read at the end of `FC Review`, except for the unmapped-owner row, which is evaluated at confirmation. Each row names a condition, a mode, the configuration key holding its number, and an `eval_order`. The lowest-ordered matching `approval` row wins; otherwise any matching `release` row applies, and approval always supersedes release.

Five rows are **reserved**: no invoice, not budgeted, mandate deviation, changed or mismatched bank details, and no mapped budget owner. Reserved rows carry `reserved = true`, cannot be disabled and cannot have their mode changed — the admin screen renders them read-only. Everything else is ordinary configuration.

| Trigger | Mode | Config key | Seeded |
|---|---|---|---|
| No invoice (§9a) | approval | — | on · reserved |
| Not budgeted | approval | — | on · reads `budgeted_confirmed` |
| Cost centre in the approval list | approval | `cfo_approval_categories` | `[Legal]` |
| Mandate deviation | approval | — | on |
| `beneficiary_status` is `changed` or `mismatch` | approval | — | on |
| No budget owner mapped for the cost centre | approval | — | on · evaluated at confirmation, not at `FC Review` |
| Amount at or above the approval threshold | approval | `cfo_approval_threshold_usd` | unset |
| Amount at or above the release threshold | release | `cfo_release_threshold_usd` | 10,000 |
| Cost centre in the release list | release | `cfo_release_categories` | empty |

**There is no category-and-amount matrix.** A matrix of that kind exists to decide which spend deserves a second pair of eyes — a question the budget owner answers on every request here. What the portal needs instead is nine triggers, five of them reserved, reading two thresholds and two cost-centre lists. Finance maintains values; nobody maintains rules.

### Evaluation order

```
no invoice, and a §9a reason applies
  → requester picks the reason and attaches its document
  → Extracting, no_invoice = true, mandate_state = none
     └─ substitute document parsed where one exists
     └─ beneficiary matched, FX snapshot, amount_usd, budget matcher — always
     └─ mandate_shadow set if the contractor has an active mandate this period
  → Awaiting Confirmation, empty draft: every field typed by hand

invoice uploaded → Extracting
  → extraction: payer (bill-to), payee, amount, currency, invoice date,
                invoice number, bank details, line items, what-for
  → beneficiary match → beneficiary_status
  → mandate match → mandate_id, mandate_variance_pct, mandate_state
  → cost centre, payer entity, country from the requester's user_defaults row
  → contractor and project suggestion from extraction and history
  → FX snapshot → amount_usd
  → budget matcher → suggested budget_line + confidence
  → Awaiting Confirmation

requester confirms
  → reviews and amends every pre-filled field
  → supplies budgeted_declared and business_need (never pre-filled)
  → validate (amount > 0, currency valid, pay_before >= today)
  → snapshot the active config version onto the request
  → mandate_state = matched        → FC Review
  → no budget_owner_scope row for
    the confirmed cost centre      → FC Review, owner_unmapped = true
  → otherwise                      → Owner Approval, assigned from
                                      budget_owner_scope, redirected by any
                                      active delegation

owner approves → FC Review
  → FC confirms cost centre, DDS line, budget line, contractor,
    payer entity, beneficiary
  → re-coded to a different cost centre, not a mandate draw
                                   → back to Owner Approval, new owner
  → evaluate stage_triggers against the request's config snapshot
       └─ any approval-mode trigger  → CFO Decision, mode = approval
       └─ else any release trigger   → CFO Decision, mode = release
       └─ else                       → Approved

Approved → resolve payment means → build payment instruction → Payment Ready
```

**The owner is derived from the cost centre the requester confirmed**, which comes pre-selected from their `user_defaults` row and stays a suggestion until the FC checks it. An owner who receives something outside their scope returns it, and an FC who re-codes sends it to the correct owner — with one exception: a mandate draw's coding comes from the mandate, so re-coding one is barred at the desk. If a draw is genuinely mis-coded, the mandate is wrong and the fix is to supersede it. Both ordinary moves are transitions with a reason, and both show in the audit trail as mis-routing, which is the signal that the cost-centre suggestion needs work.

**An unmapped cost centre never strands a request.** The "no budget owner mapped" check runs at confirmation rather than at the end of `FC Review`, because a request assigned to nobody would sit in `Owner Approval` with no one able to act on it. Instead it goes straight to the FC with `owner_unmapped` set, and that flag is the stage-3 trigger that puts it in front of the CFO. The FC's desk lists unmapped cost centres as its own filter, since each one is a mapping Finance has yet to make.

**A request keeps the configuration it started under.** `requests.config_version_id` is stamped when the requester confirms, and every stage reads that snapshot. A threshold the CFO raises on Tuesday does not silently pull Monday's in-flight requests out of the CFO's queue, and the audit trail can always answer which numbers were in force for a given decision.

### Mandate matching

Matching runs at extraction and sets `requests.mandate_state`, in two stages.

**Stage 1 — find the mandate.** A candidate is a mandate in status `active` or `suspended` whose `contractor_id` **and `currency`** equal the request's and whose period covers the request. If none, `mandate_state = none` and the request takes the ordinary chain. Mandates are constrained unique on `(contractor_id, currency)` across overlapping validity, so at most one candidate exists; the portal refuses to create an overlapping second one. Suspended mandates are candidates deliberately — that is how a suspension reaches the CFO rather than quietly dropping its payments into an ordinary owner approval.

**Stage 2 — test the candidate.** `mandate_state = matched` requires every one of:

- `payer_entity_id`, `beneficiary_id` and `currency` equal the mandate's
- `|mandate_variance_pct| ≤ tolerance_pct`, where `mandate_variance_pct = (amount − mandate.amount) / mandate.amount × 100`
- a draw is available for the period

Any failure gives `mandate_state = deviated` — including a changed payer entity, a changed beneficiary and a changed currency, not only an amount outside tolerance. A deviated draw takes the ordinary chain: the budget owner approves it like any unmandated request, and the deviation trigger then forces `CFO Decision` in `approval` mode with the specific difference named — the amount and its variance, the substituted payee or bill-to shown against the approved one, or "second invoice this period".

**Period accounting.** `period_key` is derived from the invoice date, on periods anchored to `valid_from` rather than the calendar, formatted `YYYY-Pnn` (`2026-P09` monthly, `2026-P03` quarterly). A mandate whose instalments differ period to period is not one mandate: `one_off_schedule` takes a child table of dated expected amounts, each with its own tolerance, and matches against the instalment whose date is nearest.

**A draw is claimed on entry to `Approved`, not at extraction, and released if the request is later rejected, cancelled or voided.** Claiming at extraction would let an abandoned request consume the period's only draw and push the genuine invoice into a deviation; claiming at payment would let two invoices skip the owner concurrently. `mandate_draws` has `(mandate_id, period_key, draw_seq)` unique, with a check that `draw_seq ≤ max_draws_per_period`, and the claim runs in the approving transaction.

**Expiry.** The date tested is the invoice date, not the submission date, so a September invoice submitted in October still draws on a mandate that ended 30 September. A nightly job sets `status = expired` once `valid_to` has passed and no open period remains, after warnings to the CFO and the budget owner at 60 and 30 days.

**Suspension** puts the mandate's payments back on the full chain with a CFO approval at the end. A suspended mandate still matches at stage 1 and always yields `deviated`; a CFO who suspends a mandate is asking to see those payments, and letting them fall through to an ordinary budget-owner approval would give them less scrutiny than before, not more.

**Beneficiary supersession.** When a beneficiary is superseded (§6a), every mandate pointing at it is suspended in the same transaction and its CFO notified. The mandate does not silently follow the new bank details — a changed account under a standing pre-approval is precisely the case that must reach a human. Re-pointing the mandate is a new approval that supersedes it.

A deviation the CFO approves prompts one further question on the approval screen: update the mandate, or treat this as a one-off. Updating supersedes the mandate with a new row, a new approved amount or beneficiary, and a new approval record; it never edits an approved mandate in place.

**A mandate match carries its own coding.** A mandate draw skips the owner, who would otherwise be the first to see the cost centre, so the matcher copies cost centre, DDS line and budget line from the mandate onto the request and records the budget consumption. Extraction's guesses are discarded for a mandated request; the mandate's values are the approved ones, and the FC confirms them like any other.

**Mandates also settle the invoice question.** Recurring rent and insurance are the payments most likely to arrive as a contract schedule rather than an invoice, and the no-invoice route is the wrong instrument for them — it ends at the CFO every time, which is what a mandate exists to avoid. Under a mandate the gate is satisfied by whatever document the vendor actually sends each period — a schedule, a demand, a statement — because the mandate carries the approval and the document only has to evidence the draw. §11 item 1 confirms which documents count.

### Why the CFO's triggers are these and not a category list

Three criteria decide whether something belongs in stage 3 at all. Everything else is the budget owner's to settle.

- **The amount is a poor guide to the exposure.** Legal is the clear case: a small invoice often signals a matter with material consequence, and it is low volume, so the review costs nothing. It is seeded in `cfo_approval_categories`, and any other category meeting the same test belongs there too.
- **Nobody else has the standing to decide.** Unbudgeted spend and an unmapped cost centre both mean the budget owner either does not exist or is approving money they do not have. Neither carries a threshold.
- **The earlier decisions cannot be trusted for this request.** A mandate deviation and a changed payee bank account are both cases where a signature already given does not cover what is now in front of the system.

Cash timing is the fourth reason, and the only one that scales with amount: above `cfo_release_threshold_usd` the CFO sets when the money leaves.

A per-category threshold can be added at any time as a `cfo_approval_categories` entry or a per-cost-centre release threshold. That is a configuration change Finance makes on a quarter of real data, not a rule an engineer writes now.

### SLAs and escalation

Each stage carries its own SLA from the configuration table, and the request carries `stage_started_at`, `stage_sla_hours`, `sla_paused_at` and `sla_paused_seconds`. A scheduled job compares elapsed unpaused time against the current stage's SLA.

| Stage | Seeded SLA | At half the SLA | At the SLA | At SLA + 24h |
|---|---|---|---|---|
| Owner Approval | 24h | Slack DM to the owner | Reassign to the active delegate; requester and FC notified | Notified to the CFO, who may approve the stage in the owner's place. The FC is told, and never takes the owner's decision |
| FC Review | 24h | Slack DM to the assignee | Flagged in the FC daily digest | Notified to the CFO |
| CFO Decision · release | 24h | Slack DM | Slack DM and email; FC notified | Flagged in the exception report |
| CFO Decision · approval | 48h | Slack DM | Slack DM and email; FC notified | Flagged in the exception report |
| Blocker urgency | 4h at every stage | Slack DM | Slack DM and email | Flagged immediately |

Escalation reassigns and stamps `escalated_at`; it never advances the chain. **Nothing is ever approved, released or moved to the next stage by the passage of time.** *Request information* sets `sla_paused_at`; the requester's reply clears it and adds the interval to `sla_paused_seconds`.

Urgency no longer changes who approves — the chain is the chain — so `urgency = blocker` now shortens every stage's SLA to `blocker_sla_hours` instead of skipping stages. That is what urgency should mean: the same people, faster. The five urgency levels in the Sheet — of which 96% of requests used one — collapse to `normal` and `blocker`.

---

## 6. Payment means resolution

On entry to `Payment Ready`, the resolver evaluates `payment_means` against `(country_id, cost_centre_id, currency)` and selects the first match by priority, yielding a payer entity, bank account and rail.

`requests.payer_entity_id` is a separate field, extracted from the invoice's bill-to party, falling back to the requester's default entity, and confirmed by the FC. It constrains the resolver rather than feeding it: rows whose `payer_entity_id` differs from the confirmed value are excluded before matching. When no row survives, the request holds at `Approved` and is flagged to the FC, with two remedies: override the means with a recorded reason, which keeps the chain intact; or correct the payer entity, which voids every stage and returns the request to `Awaiting Confirmation`, since the entity paying is part of what was approved. Silent selection of a bank account the FC did not intend is the failure this guards against.

Seed data, from the current process:

| Payer entity | Jurisdiction | Currency | Account | Share |
|---|---|---|---|---|
| Provectus IT, inc. | USA | USD (pays suppliers in USD and their local currency) | Transit Privatbank, Chase Platinum \*1952, Chase Analysis \*5513 | ~73% |
| КОВОРК45 ТОВ | Ukraine | UAH | Privatbank UAH | ~10% |
| Provectus Poland sp. z o.o. | Poland | PLN | mBank *(to confirm)* | ~6% |
| Provectus Canada, Inc. | Canada | USD / CAD | *(to confirm)* | ~5% |
| Provectus IT Costa Rica S.R.L. | Costa Rica | USD | *(to confirm)* | ~3% |
| Provectus Labs LLC | Russia (legacy) | RUB / USD | Raiffeisen Kazan (legacy) | <1% |

Shares are rounded and taken from the current Sheet; they do not sum to exactly 100%.

Current currency mix by request count: UAH 52%, USD 36%, PLN 8%, EUR 4%, with CAD and RUB below the rounding floor. Entity share and currency share differ because the US entity pays many suppliers in their local currency — the 73% figure counts requests billed to Provectus IT, inc., not USD payments. CAD and RUB need an FX and rail answer before either is enabled.

Three accounts are unconfirmed and one entity is legacy. Resolution rules cannot be seeded accurately until Finance confirms the matrix — §11, item 4.

**Payment cycle.** `payment_calendar` holds the Tue/Fri cycle plus per-entity cutoffs and holidays. `expected_payment_date` is the first cycle date after approval that clears the resolved means' cutoff, recalculated whenever approval or means changes.

**The Payment Ops step.** Payment Ops works a queue filtered to `Payment Ready`, grouped by payer entity and currency with a per-group total. They export a batch (§6a), execute it in the client-bank, then mark items `Paid` individually or in bulk for a whole group, attaching a bank reference. Each mark writes a `payments` row and a `payment_recorded` event, updates `amount_paid` and `paid_at`, and fires the requester notification. An instalment writes a `payments` row and moves the request to `Partially Paid` until `amount_paid` reaches `amount`.

---

## 6a. Beneficiaries and the payment instruction

The requirement that payment details be extractable into a client-bank order is not a reporting feature. It decides how bank details are modelled, and it introduces the control that matters most in accounts payable.

### The payment instruction

On entry to `Payment Ready`, the portal builds a `payment_instructions` row: a complete, self-contained set of everything a bank needs, snapshotted so a later change to a beneficiary record cannot alter an instruction already issued.

**Validation runs before the request may enter `Payment Ready`**, per rail:

| Rail | Checks |
|---|---|
| SEPA | IBAN present and its ISO 7064 MOD 97-10 check digits valid, country in the SEPA zone, currency = EUR, unstructured remittance ≤ 140 chars, `settlement_method` set to `sepa_sct` or `sepa_inst` |
| Wire (SWIFT) | BIC well-formed (ISO 9362, 8 or 11 chars), beneficiary name and address present, intermediary bank required for some corridors, `charge_bearer` set |
| Local — Ukraine | UA IBAN (29 chars) check digits valid, EDRPOU / tax ID present, purpose-of-payment narrative present and within the local length cap |
| Local — Poland | 26-digit NRB check digits valid, currency = PLN |
| Local — USA | 9-digit ABA routing check digit valid, account number present, `settlement_method` set to `ach` or `fedwire` |
| Local — Canada, Costa Rica | Seeded once §11 item 4 confirms the accounts and rails; until then these entities have no active `payment_means` row and no request can reach `Payment Ready` through them |
| Card | Blocked. No validator is defined, so the rail is inactive. Card spend stays outside this process until Finance asks for it |

Every instruction carries a rail with a defined validator, or it does not reach `Payment Ready`. A failed validation holds the request at `Approved` with the specific errors listed for the FC. The alternative — letting an invalid instruction reach the payment queue — trades a portal error for a bank rejection discovered on payment day.

### Export

Payment Ops exports a batch for a payer entity, currency and rail:

- **ISO 20022 `pain.001.001.09` XML** — the standard message for bulk credit transfer initiation. Group header carries `message_id`, control sum and instruction count; each instruction carries its `end_to_end_id`. §11 item 2 establishes which of Provectus's banks actually accept it.
- **Per-bank CSV** — a row in `bank_export_templates` per `payer_entity` × bank, since Privatbank, Chase and mBank each accept a different column layout, and the Ukrainian and Polish client-banks are the ones least likely to take `pain.001` at all.
- **JSON** — the same instruction shaped for a future direct API integration.

Exports write a `payment_batches` row and stamp every included instruction with `exported_at` and `export_batch_id`. Re-export of an already-exported instruction requires an explicit override, because the duplicate-payment risk in a bulk upload workflow is a file uploaded twice.

`end_to_end_id` is what makes the loop closable later: a bank statement echoes it back, so an eventual statement import can match payments to requests and set `Paid` automatically. Building that import is out of scope; issuing the identifier now is what keeps it cheap.

### Beneficiary control

An extracted invoice carries bank details. Treating those as payment instructions without a check is the mechanism behind invoice-redirection fraud: an attacker sends a real-looking invoice from a known vendor with substituted account details, and an efficient AP process pays it. The registry exists to stop that.

On extraction, the portal compares the invoice's bank details against the contractor's registered beneficiaries and sets `beneficiary_status`:

| Status | Meaning | Consequence |
|---|---|---|
| `matched` | Details equal an active, verified beneficiary | Normal flow |
| `new` | Contractor has no registered beneficiary | The chain proceeds normally. Registration (§6b) runs alongside; the request cannot reach `Payment Ready` until the beneficiary is verified |
| `pending_verification` | Registered by the administrator; the second verifier has not signed | Same as `new`, and visible in the queues as its own filter |
| `changed` | Details differ from the contractor's active beneficiary | **Forces `CFO Decision` in approval mode.** Requires out-of-band confirmation with the vendor, recorded with the verifier's name and method |
| `mismatch` | Beneficiary legal name differs materially from the contractor on record | Forces `CFO Decision` in approval mode |

Verification is never performed by replying to the contact details on the invoice itself. The FC screen states this and records `verification_method`.

---

## 6b. Adding a new vendor

**One named person — the Vendor Administrator — adds and amends the registry.** Nobody else can create a payable bank account, and the portal has no other path to one. The concentration is the control: a single person who can be asked, trained and held accountable is easier to govern than a process with several entry points, and every action they take is on the record.

Self-service registration by the vendor has no place here. It moves the trust to an email address, and an email address chosen by whoever supplies it is not independent evidence: a fabricated address produces a fabricated vendor carrying the process's own blessing.

### What the administrator does

For each new vendor, or each change to an existing one, the administrator records legal name, address, tax ID, bank account, IBAN, SWIFT/BIC and local codes, and attaches the **evidence** they worked from — a signed contract, a bank letter, a vendor form on letterhead. Evidence is mandatory; the form does not save without it. Extraction reads the attached document and compares it field by field against what the administrator typed, so a transcription slip is caught at entry rather than at the bank.

Bank details are never updated in place. A change writes a new `beneficiaries` row and supersedes the old one, so the register shows every account a vendor has ever had, when it changed, on what evidence, and who made the change.

### The audit trail

`contractor_events` is append-only and mirrors `request_events` — same actor, role, source, IP and snapshot columns — carrying `vendor_created`, `beneficiary_registered`, `beneficiary_superseded`, `evidence_attached`, `documents_compared`, `verification_recorded` and `vendor_deactivated`. A vendor's detail screen shows its full history in one list, and the **Vendor register report** — every addition and change in the period, with who, when and on what evidence — goes to the CFO and the FC monthly and is one of the standing reports in §10.

### Two operational points this concentration creates

**Segregation of duties.** The Vendor Administrator must not also hold `payment_ops`, and must not be a budget owner or the CFO. One person who can both create a payee and release a payment to it is the classic single-actor fraud, and the portal enforces the role exclusion rather than relying on the org chart. Being the FC is acceptable, since the FC neither authorises spend nor executes payment.

**A named backup.** One administrator is a single point of failure for every first payment to a new supplier. A named deputy, activated by the CFO for a date range, keeps the register moving during absence — and the register report shows which of the two acted, so the backup does not dilute the accountability.

### What stays from the previous design

A `new` beneficiary still does not block approval. Whether Provectus wants to spend the money and where the money goes are different questions, so the chain runs while the register entry is made, and the two meet at the `Payment Ready` gate. The registry is company-wide, so the second department to work with a supplier does nothing.

Verification effort still scales with exposure — a documentary check on small first payments, a second verifier and a callback above `vendor_two_verifier_threshold_usd`. The second verifier is a second person confirming the administrator's entry against the evidence, which is also what keeps the single-administrator model honest.

---

## 7. Approvals in the portal

Three stages means three screens, each showing only what its holder decides. All three share one bulk-action panel and one flag-exclusion rule, described under the CFO console below.

**The budget owner's queue** asks one question: is this spend wanted. Columns: number, requester, contractor, what the invoice is for, amount, currency, cost centre, budget line with consumption to date, age against SLA, pay-before date. No payment mechanics — the owner is not deciding where the money goes. Actions: Approve, Reject, Return to requester, Request information; the last three require text.

**The FC's desk** is a working screen, not an approval queue: every field beside the invoice, with the extracted value, the requester's value and the confidence on each, plus the beneficiary, the payment means and the instruction's validation result. Actions: Pass to the next stage, Re-code (which may send it back to a different owner), Return to requester, Reject the invoice. **Mandate draws appear as their own group** — coding fixed, beneficiary fixed, the only question being whether the document evidences the draw — and are confirmable in bulk.

Every screen shows **what has already been decided** — the owner and the time they signed, or, for a mandate draw, the mandate and its two signatures — plus the FC's check, and the configuration version the request is running under. No stage decides blind.

### The CFO console

The CFO gets a screen of its own, not a filtered view of the approval queue. It is the only place in the portal where one person is asked two different questions about two different sets of work in the same sitting, so it is built as two tabs with a shared header, and it is where bulk action carries the most weight: the release tab is designed around it.

**Header, always visible.** Counts and totals by currency for each tab, the next two payment dates with their committed totals, and the count of anything breaching SLA. The CFO should be able to tell in five seconds whether this needs ten minutes or two.

**Tab 1 · Releases.** The high-volume tab, where the amount is already agreed and the question is timing. A date-grouped list: payment date, payer entity, currency, amount, payee, requester, budget line, and a running total per group.

- **Bulk release by payment date, payer entity or currency** — select a group header and release everything under it, or select rows across groups.
- **Move the date** on a selection before releasing, which is what makes this a cash-management screen rather than a rubber stamp: pushing eleven payments from Tuesday to Friday is one action, and each moved request records the new date and the reason.
- Sort by amount to release the long tail first and open the three largest individually.

**Tab 2 · Approvals.** The low-volume, high-consequence tab. Each row leads with **why it arrived** — no invoice, unbudgeted, Legal, mandate deviation, bank details changed, no mapped owner — because the reason, not the amount, is what the CFO is being asked about. Grouped by reason rather than by date.

- **Bulk approve is available and deliberately narrow.** It works within one reason group, never across reasons, so a run of unbudgeted small purchases can clear together while a bank-detail change never rides along with them.
- **Two reasons are excluded from bulk entirely**: changed or mismatched bank details, and mandate deviations. Both are cases where the thing to notice is a specific difference on a specific request, and both are the fraud-shaped cases. They open individually or not at all.
- Reject is never bulk. Declining a payment needs a reason per request, and a shared reason across a selection is not one.

**Both tabs share the confirmation panel.** Selecting rows and acting opens a panel restating count, total by currency, the date range affected, and every item carrying a flag: `beneficiary_status` of `changed`, `mismatch` or `new`; a mandate deviation; `mandate_shadow`; extraction confidence below 0.6 on any financial field; budget-match confidence below 0.6; the budget line above 90% consumed against `budget_lines.budget_amount`; or a suspected duplicate invoice. **Flagged items are excluded from the bulk action by default and must be opened individually.**

The reason a request reached the CFO is not itself a flag — every row in the Approvals tab has one, so flagging them all would make bulk approval unreachable. Grouping by reason already does that work. Bulk action is where controls quietly fail; the friction sits here, on the exceptions, rather than on the routine.

One `request_events` row per request, each with its own `decision_snapshot` recording what the CFO was shown at that moment, all sharing a `bulk_action_id`. A bulk release of forty payments is forty defensible decisions, not one.

**The Deputy CFO sees the same console.** `deputy_activations` (`deputy_user_id`, `mode`, `starts_on`, `ends_on`, `activated_by`, `reason`) carries the arrangement: `mode = standing` lets the deputy act at any time, `mode = absence` only inside a dated window the CFO or CEO opens. Outside an active window the console is read-only for the deputy, with the reason shown on the disabled buttons, so they can see what is waiting without being able to act. §11 item 10 settles which mode Provectus wants.

**Bulk elsewhere.** The budget owner's queue and the FC's desk use the same panel and the same flag-exclusion rule, and neither offers bulk reject. Mandate draws on the FC desk are the one group designed for bulk confirmation, since their coding and beneficiary are fixed by the mandate.

**A paid request's detail screen** carries one further action: raise a correcting request. It opens a new request pre-filled from the original with `corrects_request_id` set, which is how an overpayment or a payment to the wrong beneficiary is put right.

**Delegation.** A budget owner sets a delegate for a date range, scoped to all their cost centres or to named ones (one `delegations` row per cost centre). Requests go to the delegate and record both parties. With an owner's signature now required on every request, delegation is no longer a convenience: without it, one person's leave stalls their whole cost centre.

**What this costs the owners.** Roughly 300 requests a year, each needing one owner decision that previously did not exist — about six a week across all owners, or one every other week for a dozen of them. Mandates take the recurring ones out of that count entirely. It is worth stating plainly: this design moves work *to* the budget owners in order to move it away from the CFO, and the volume it moves is small.

---

## 8. Slack surface

| Interaction | Behaviour |
|---|---|
| `/payment` | Opens a short modal: invoice file, urgency, on-behalf-of. Nothing else is asked yet |
| Extraction DM | Seconds later, the bot DMs "Request #N — extracted from *invoice.pdf*" with a **Review and submit** button |
| Confirmation modal | Pre-filled with every extracted field, each labelled with its confidence and marked when low. The requester edits anything and supplies the two fields that are never extracted: **budgeted Yes/No** and **business need** |
| `/payment-status [#]` | Current status, assigned approver, expected payment date, blockers. No argument lists the caller's open requests |
| `/payment-upload [#]` | Attaches an invoice to a request sitting in `Incomplete`, starting extraction |
| `/vendor-new` | Opens the vendor register form for the Vendor Administrator |
| DM notifications | Extraction ready, submission confirmation, invoice reminders, approval outcome, escalation notice, payment confirmation |
| `#finance_ops` | New request ready for FC review; FC daily digest |
| `#payment_ops` | Cycle-day queue summary: count and total by currency and entity |
| Approver DM | "N requests await your approval · oldest 18h" with a deep link to the portal queue. Batched hourly during working hours |

Nine typed fields reduce to four, two of them single taps. Amount, currency, contractor, invoice description and bank details come from the invoice; **cost centre, payer entity and country come pre-selected from the requester's `user_defaults` row**; pay-before defaults to the invoice due date or the next cycle. The requester picks urgency and, where relevant, who they are submitting for; then supplies the judgement no document contains — is this budgeted, and why are we paying it — and corrects whatever the extraction got wrong.

**The default cost centre is a suggestion, never a constraint.** The field is a searchable dropdown over every cost centre, pre-set to the requester's default. Choosing a different one takes two clicks and needs nobody's permission, so someone working across departments never has to ask. An override sets `cost_centre_source = requester_override`, which shows as a flag on the FC desk: not a problem to resolve, a signal about whether that person's default is right. A requester whose overrides outnumber their defaults has the wrong default, and the FC changes the row. An FC re-code sets `fc_recode` instead, so the FC's own corrections never read as the requester's choices and the signal stays clean.

**Two modals, not one**, because extraction takes seconds and a Slack modal that waits is a Slack modal that times out. The first captures the file and closes immediately; the second opens from a DM button once extraction has finished. A requester who ignores the DM has a request sitting in `Awaiting Confirmation`, which the reminder job chases like any other stalled state.

**The confirmation screen shows the invoice.** Field-level confidence is only useful next to the document it came from, so the modal links to a portal view with the invoice rendered beside the extracted values and the differing fields highlighted. Requesters who work in the portal can confirm there instead of in Slack; the two paths write the same events.

**Notification delivery** runs through `notification_outbox` — rows written in the same transaction as the state change, dispatched by the job runner with retry and dead-lettering. Slack being briefly unreachable must never lose a notification or roll back an approval. Every dispatch writes a `notification_sent` event, which makes "the bot never told me" an answerable question.

---

## 9. Invoice intake and extraction

The invoice is the entry point of the process, not an attachment to it. Everything downstream reads from what the extraction produced and the requester confirmed.

**Intake.** Four channels replace the three disconnected ones in use today (Slack DM, email, Drive link): the Slack modal upload, portal upload, a Drive link pasted into the form (the portal copies the file), and a monitored `invoices@` mailbox. Every path lands the bytes in object storage at `requests/{uuid}/{sha256}.{ext}`, with versioning and object lock enabled, and starts extraction.

### Extracted fields

| Field | Maps to | Note |
|---|---|---|
| Bill-to party | `payer_entity_id` | Which Provectus entity the vendor invoiced. Resolved against `payer_entities` by legal name and tax ID |
| Vendor / payee legal name | `contractor_id` or `contractor_freetext` | Matched against the contractor registry |
| Vendor tax ID | Contractor match key | A stronger key than name; carries across spelling variants |
| Invoice number, invoice date, due date | `remittance_reference`, `pay_before` default | Due date seeds pay-before when it falls after the next cycle |
| Total amount and currency | `amount`, `currency` | Net, VAT and gross captured separately; gross is the payable |
| Bank details — account, IBAN, SWIFT/BIC, local code, bank name | Beneficiary comparison (§6a) | Never applied directly to a payment; always compared against the registry first |
| Line items and description | `invoice_description` | The *what for*, editable by the requester |
| Purchase order or contract reference | `project_id` suggestion | |

Extraction combines text-layer parsing for digital PDFs, OCR for scans, and a vision-language model for layout-variable invoices, with `extraction_templates` supplying per-vendor hints. Each field is returned with a confidence score; anything below threshold is flagged in the confirmation screen rather than silently accepted.

**Every field is a suggestion.** The requester's confirmation is what makes a value real, and `request_field_provenance` records both, so the gap between them is measurable. Two fields are never extracted: `budgeted_declared` and `business_need`. Both are judgements about intent that no document contains, and pre-filling them would invite confirmation of a guess.

**Failure is a normal path.** An unreadable scan, a foreign-language invoice, or a receipt that is not an invoice at all produces `extraction_status = failed` and an empty confirmation screen — the requester fills it manually and the request proceeds. The one case that returns to `Incomplete` is a file that is not a payment document at all.

**Duplicate detection.** The `sha256` content hash catches the same file submitted twice. A softer check — same vendor, same invoice number, same amount — flags likely duplicates to the FC even when the file differs, which is the shape a duplicate payment actually takes.

**Drive mirror.** A scheduled job writes a copy to `Invoices / [Year] / [Payer Entity] / [Cost Centre] / [Request#]_[Contractor]_invoice.[ext]` and stores the `drive_file_id`. The Drive tree is a browsing convenience for finance and audit, never read back as authoritative. A divergence resolves in object storage's favour.

**Missing invoice.** A request submitted without one sits in `Incomplete` until either a document arrives or the requester takes the no-invoice route (§9a). Reminder at 24h, second reminder plus FC notice at 48h, auto-cancelled at 14 days with the requester notified. The only way forward without a document is the no-invoice route in §9a; which documents satisfy the gate for a mandated payment is §11 item 1.

---

## 9a. The no-invoice route

Some payments genuinely never produce an invoice: a prepayment against a contract not yet performed, a deposit, a statutory or tax payment, a bank charge, a court or notary fee, a small supplier that issues only a receipt after the fact. A gate with no exception for these forces the people who hit them to route around the system, which is worse than a controlled exception inside it.

**The route is designed to be usable and to stay rare.** Four things do that work: an amount cap, a closed list of reasons, manual entry, and a CFO approval on every one.

### 1 · An amount cap

`no_invoice_max_usd`, seeded **1,000**, is a hard ceiling in the configuration table the CEO and CFO own. Above it the route is unavailable: the reason picker does not appear, and a request whose amount is raised past the cap after the reason was chosen is returned to the requester. The cap is what makes the rest of the controls proportionate — a payment with no document and no ceiling is an open door, and one with no document and a small ceiling is an administrative convenience.

A payment above the cap that genuinely has no invoice is a conversation with the FC, not a form. In practice it is a prepayment or a deposit, and the right instrument for those is a contract attached as the supporting document, which puts the request back on the ordinary path.

### 2 · A closed list of reasons

The requester picks from `no_invoice_reasons`, a Finance-maintained list, and cannot type a free-text reason instead. Seeded:

| Reason | Substitute document | Note |
|---|---|---|
| Prepayment or advance against a contract | Contract or order confirmation | — |
| Deposit or security payment | Contract | — |
| Statutory, tax or customs payment | Assessment or notice | — |
| Bank charge or fee | — | — |
| Court, notary or registry fee | — | — |
| Supplier invoices only after payment | — | — |
| Other, with the FC's prior agreement | — | Required: what it is and which FC agreed |

A reason carrying "required" will not submit without a file attached. That file is stored as a `request_invoices` row with `document_kind = substitute`, and it runs through extraction like any other document — a contract yields a payee, an amount and often bank details worth comparing. Free text exists only inside the last row, where the FC has already been consulted.

**A no-invoice request still passes through `Extracting`**, with or without a document. That state does more than parse a file: it matches the beneficiary against the registry, snapshots the FX rate, computes `amount_usd` and runs the budget matcher. Skipping it would leave `beneficiary_status` and `amount_usd` unset on exactly the requests that most need a CFO to see them. With no document, extraction simply produces an empty draft and those steps run on the requester's own entries once confirmed.

### 3 · Manual entry, deliberately

There is nothing to extract, so the requester fills every field by hand: amount, currency, payee, cost centre, payer entity, pay-before, business need. The confirmation screen opens empty rather than pre-filled. Filling a form by hand against confirming an extracted draft is enough of a difference to make this the second choice, without making it unavailable.

### 4 · A reserved CFO approval

`no_invoice = true` is a **reserved stage-3 trigger**, so the chain always ends at `CFO Decision` in approval mode regardless of amount, category or configuration. The budget owner still approves first and the FC still checks. Nobody can switch this trigger off.

A no-invoice request never matches a mandate. `mandate_state` is forced to `none`, because a mandate draw is evidenced by the document that arrives each period, and a request with no document is not a draw.

**That leaves a gap the design closes explicitly.** A no-invoice payment to a contractor who has an active mandate consumes no draw, so the period's real invoice could still be paid in full afterwards — the double-payment control the mandate exists for, bypassed. So the matcher flags it: a no-invoice request whose contractor has an active mandate covering the period is marked `mandate_shadow = true` and shown, on both the FC desk and the CFO's approval tab, beside that period's draw status. If the FC confirms it is the period's payment, the request claims the draw on entry to `Approved` like any other; if it is genuinely additional — an advance on top of the rent — the draw stays open and the reason is recorded.

### 5 · Why nothing is owed afterwards

**The CFO's approval is the supporting record.** A request that reaches `Paid` by this route owes nothing afterwards: no due date, no chasing, no obligation to close. The audit trail already holds the reason, the substitute document where one was required, the requester's justification, the budget owner's signature, the FC's check and the CFO's decision with the snapshot of what they were shown. That is a stronger record than an invoice arriving three weeks later with nobody reading it.

A requester who does receive an invoice afterwards can still attach it — the button stays on the request — and it files into the Drive hierarchy like any other document. Nothing depends on them doing so.

This is the change that makes the route cheap enough to be worth having. A tracked obligation on a $200 bank charge costs more to administer than the charge, and an obligation nobody enforces is a control in name only. The cap and the CFO's signature do the work instead.

### Keeping "rare" a measurable word

The **no-invoice usage report** counts requests by reason, by requester and by cost centre per quarter, against total volume and against the cap. If a reason becomes routine the answer is usually a process fix rather than a tighter control — a supplier that never invoices belongs on a mandate, and so does a recurring statutory payment. Finance reviews the report quarterly and decides which reasons to retire and whether the cap is in the right place.

**The volume consequence is worth stating.** Every no-invoice request reaches the CFO, so if the route is used forty times a year that is forty extra CFO decisions, each on a payment under the cap. The Approvals tab groups them together and they bulk-approve as one reason group, which is what keeps that from being forty interruptions.

---

## 10. Sheet mirror and reporting

A job writes three protected tabs every five minutes and on demand:

- **`Requests`** — one row per request, current state, all fields. Column order follows today's `Requests_list`, including *Finance Dept assignee* and *Provectus payer*, so existing habits and downstream references survive.
- **`Audit_Log`** — flattened `request_events`, most recent first.
- **`Payment_Queue`** — the `Payment Ready` view grouped by entity and currency.

Sheet protection permits writes only from the service account. An edit made in the mirror is overwritten within five minutes; the protection makes that explicit rather than surprising.

Standing reports render in the portal and export as static HTML, so they can also be published through whichever internal report-hosting pattern IT standardises on: payment cycle summary; approval performance per stage, with time spent at owner, FC and CFO separately; budget utilisation by cost centre; invoice compliance; requester activity; exception report; **vendor register report** — every addition and amendment in the period with who, when and on what evidence; **configuration change log** — every threshold change with author, reason and the old and new values; and **no-invoice usage** — requests by reason, requester and cost centre per quarter, against total volume and against the cap.

---

## 11. Open questions for Finance

Each names the phase it affects. Items 16 and 17 are policy constraints rather than seed data; the rest block a build step.

1. **What document satisfies the gate for a mandated payment** *(Phase 3)*. A mandated payment may not receive an invoice each period, and the no-invoice route is the wrong answer for it — that route ends at the CFO every time. Confirm which of these Finance will accept as the per-period document: the vendor's own demand or statement, the contract payment schedule re-referenced each period, or a Finance-generated internal voucher. All three are readable by the extraction and none requires an exemption.
2. **Which banks accept a file upload at all** *(design confirmation now; specimens before Phase 2)*. For each client-bank: does it accept bulk upload, and does it list ISO 20022 `pain.001` among its formats? A yes/no per bank confirms the export design. The per-bank column layouts cannot be authored without a specimen or a published spec, so those are needed before `bank_export_templates` is seeded in Phase 2 — ahead of the exporter itself, which is Phase 4.
2a. **The no-invoice cap and reason list** *(Phase 3)*. Confirm `no_invoice_max_usd` at $1,000, and whether it should differ by payer entity as the release threshold can. §9a seeds seven reasons; confirm the list and which of them require a substitute document. Name who may retire a reason.
2b. **Requester defaults** *(Phase 1)*. A default cost centre, payer entity and country per portal user. "Budget centre" is the **profit/cost centre** — the Sheet's existing column, and the field that selects the budget owner. What is needed is the starting map of requester to default cost centre; it is item 13 seen from the other side, and the two are filled in together.
3. **The Vendor Administrator, their deputy and the verification bands** *(Phase 2)*. Name the one person who may add or amend a vendor, and their named deputy. Confirm they hold no payment, budget-owner or CFO role. Confirm the second-verifier threshold (seeded $10,000), name the second verifiers, and name the watch-list jurisdictions.
4. **Payment means matrix** *(Phase 2)*. Three payer entities have unconfirmed bank accounts, and the rail per country-and-currency combination is undocumented. Is Provectus Labs LLC still transacting, or seeded inactive? Is CAD in active use?
5. **Invoice languages and formats** *(Phase 1)*. Which languages and scripts appear across the six entities, and what share of invoices arrive as scans rather than digital PDFs? Both drive the extraction approach.
6. **Purpose codes** *(Phase 2)*. Do Ukrainian or Polish payments require a structured purpose-of-payment code, and from which list?
7. **Release threshold by entity** *(Phase 3)*. Should `cfo_release_threshold_usd` differ by payer entity? $10,000 carries different weight in the Ukrainian entity than in the US one, and the config table supports a per-entity value from day one.
8. **The CFO approval list** *(Phase 3)*. Legal is seeded as the only category always requiring full CFO approval. Name any others — contractor payments, anything touching a related party. Also: is there an amount above which the CFO should approve rather than release (`cfo_approval_threshold_usd`, currently unset)?
9. **Deleted category rules** *(Phase 3)*. The HR, travel, branded-goods and medical-insurance thresholds are gone, replaced by the budget owner's signature on every request. Confirm none needs to come back as a `cfo_approval_categories` entry on day one, or name the ones that do.
10. **Deputy CFO** *(Phase 3)*. Who is the Deputy CFO for release and for approval, and does the deputy act always, or only in the CFO's absence?
11. **Mandate terms** *(Phase 3)*. Confirm the ±5% default tolerance and that it is measured against the approved amount rather than the last payment; the maximum mandate duration before re-approval (twelve months proposed); whether any category is barred from mandates; and that a mandate needs both the budget owner's and the CFO's signature. The initial mandate set — which recurring payments get one on day 1 — is the seeding task.
12. **Who else holds the config keys** *(Phase 3)*. The CEO and CFO can write `routing_config`. Confirm nobody else, including the FC, and confirm that changes take effect immediately on a single edit with a mandatory reason.
13. **Budget owner mapping** *(Phase 3, largest dependency)*. Which named person owns which cost centre, and who is their standing delegate? Every request now needs one, so an unmapped cost centre sends its spend to the CFO. This is the item that decides whether the chain reduces the CFO's load or increases it.
14. **Budget source of truth** *(Phase 1)*. Is a Prophix export per cost centre × DDS line × period available on a schedule, and at what granularity?
15. **FX policy** *(Phase 1)*. Which rate, from which source, as of which date? A request near a threshold routes differently depending on this answer.
16. **Retention** *(Phase 1)*. How long are requests, invoices and audit events retained, under whose obligation, across six payer entities and their jurisdictions?
17. **Data residency** *(Phase 1)*. Do the Poland or Ukraine entities constrain where invoice files may be stored, and does sending invoice images to a hosted extraction model raise the same constraint?
18. **Historical migration** *(Phase 1 for request history, Phase 2 for beneficiaries)*. Load the full Sheet history read-only, the last twelve months, or start clean with the old Sheet archived? The answer sets the starting value of `requests.number`. Separately, the paid history is the natural seed for the beneficiary registry — a bank account Provectus has paid repeatedly without incident is the strongest evidence available. Whether a historical account may be seeded as `verified` or must be re-verified on first use is a control decision for item 3.

---

## 12. Build plan for the Claude Code session

### Stack

TypeScript throughout: Next.js (App Router) serving the portal, the API and the Slack endpoints from one deployable; Postgres via Drizzle or Prisma; Zod at every boundary; `@slack/bolt` for the bot; a Postgres-backed job queue (`pg-boss` or equivalent, no Redis); Playwright for end-to-end tests.

The stack is negotiable. The constraints are not: one deployable, one database, no additional service for IT to operate, and no cloud-provider SDK outside the storage adapter.

### Repository layout

```
payment-portal/
  app/                      # Next.js routes: portal screens + API
  src/
    domain/
      state-machine.ts      # the only writer of requests.status
      chain.ts              # stage advance + trigger evaluation
      mandates.ts           # matching, tolerance, period accounting
      extraction/           # parse, OCR, VLM, per-vendor templates
      beneficiary.ts        # registry match, change detection
      vendor-register.ts    # registration, evidence compare, verification bands
      payment-instruction/  # build, validate per rail
      payment-means.ts
      budget-matcher.ts
      fx.ts
    db/schema/              # migrations, seed
    integrations/
      slack/                # modals, commands, dispatcher
      storage/              # S3/GCS behind one interface
      drive/                # mirror job
      sheets/               # mirror job
      prophix/              # scheduled budget-line import
      bank-export/          # pain.001 XML, per-bank CSV, JSON
    jobs/                   # timeouts, reminders, mirrors, digests
    auth/                   # Cloudflare Access JWT verification, RBAC
  tests/
    domain/                 # routing and state-machine tables
    e2e/
  docs/
    DESIGN.md               # this document
    CONFIG.md               # seeded thresholds and triggers, with rationale
```

### Phases

Each phase ends deployable and independently valuable.

Extraction is Phase 1 work: the submission flow reads from it, so nothing downstream can be built or tested without it.

**Phase 1 — Invoice-first intake (4 weeks).** Schema and migrations; state machine with the `request_events` trigger; Cloudflare Access auth and RBAC; invoice upload to object storage from the Slack modal, the portal and a pasted Drive link; content-hash duplicate detection; **the extraction pipeline** (text-layer parsing, OCR, VLM fallback, per-field confidence, `request_field_provenance`); the two-modal Slack flow and the portal confirmation screen with the invoice rendered beside the extracted values; `user_defaults` with its FC admin screen and pre-selection on the submission form; contractor and payer-entity matching; `contractor_payment_history`, seeded from the migrated Sheet history and thereafter maintained from `payments`, behind the approver's contractor panel; `notification_outbox`, `notification_templates` and the dispatcher; the invoice reminder and 14-day auto-cancel job; the FC daily digest and the `#finance_ops` channel post; FX snapshot and `fx_rates`; Prophix budget-line import and the budget matcher; the FC desk and the audit browser; Sheet history migration. Phase 1 runs two states past confirmation — `FC Review` and `Approved` — with the FC passing everything straight through; the owner and CFO stages arrive in Phase 3, and the no-invoice route ships with them, since a route whose only control is a CFO approval cannot ship before the CFO stage exists. It runs alongside the existing Sheet process with a small group of requesters, and the existing Sheet remains the approval record until Phase 3.

The notification outbox is a Phase 1 dependency: the *Review and submit* DM is what carries a request from `Extracting` to a human, so the two-modal flow does not work without it.

Phase 1 is where extraction quality gets measured. `request_field_provenance` turns the first weeks of parallel running into a per-field accuracy number, and that number is what tells Finance how much of the FC's check can eventually be trusted to the extraction.

**Phase 2 — Beneficiaries and payment instructions (3 weeks).** Beneficiary registry seeded from the migrated payment history, with supersession and the vendor administrator role; bank-detail change detection and the `beneficiary_status` gate; the vendor register screen, `beneficiary_registrations`, `vendor_admin_assignments`, `/vendor-new`, and the `contractor_events` audit trail; payment-instruction build, supersession and per-rail validation; payment-means resolver and admin; `bank_export_templates` and its admin screen; payment calendar. This phase sits before the approval chain deliberately: a chain that ends in a payment to an unverified account is worse than today's process.

**Phase 3 — The approval chain (4 weeks).** The three stages and their transitions; `routing_config`, `config_versions` and `stage_triggers` with the CEO/CFO admin screen, its mandatory reason, its impact preview and its change notifications; per-request config snapshot; budget owner scope and delegations; the budget owner queue and the FC desk; the **CFO console** — two tabs, bulk release by date, entity and currency, date-move on a selection with `cfo_payment_date`, bulk approve within one reason group, the excluded reasons, and the shared confirmation panel; `deputy_activations`; the **no-invoice route** — the `no_invoice_max_usd` cap, `no_invoice_reasons`, the reason picker, the substitute-document upload, manual entry, `mandate_shadow` detection, and the reserved trigger that ends every one of them at the CFO; per-stage SLA, reminder and escalation jobs; hourly batched approver DMs; **payment mandates** — registry, joint owner and CFO approval screen, matching and tolerance, `mandate_draws` period accounting, deviation display, supersede-on-update, expiry warnings at 60 and 30 days.

The admin screen previews a change before it is committed: how many of the last ninety days' requests would have reached the CFO under the proposed numbers against the current ones. Lowering the release threshold adds CFO work, and that should be a number on the screen rather than a discovery the following week.

**Phase 4 — Payment execution and mirrors (3 weeks).** Payment Ops queue with bulk mark-paid and the `payments` table; batch export as `pain.001` XML, per-bank CSV and JSON driven by `bank_export_templates`, with `payment_batches`, control sums and re-export guard; the correcting-request flow (`corrects_request_id`, raised from a paid request's detail screen); Sheet mirror; Drive mirror; `/payment-status` and `/payment-upload`; the `#payment_ops` cycle-day post; requester payment notifications; the no-invoice usage report. The Sheet becomes an output at the end of this phase and the old process retires.

**Phase 5 — Tuning and reporting (3 weeks).** `extraction_templates` learned from provenance data; `invoices@` email intake; the softer duplicate check on vendor, invoice number and amount, which extends Phase 1's content-hash check; budget matcher tuning; reporting screens and scheduled static publication; per-user notification preferences; threshold recalibration on a quarter of data. Bank statement import, which would close the payment loop automatically via `end_to_end_id`, is scoped here for a later decision rather than built.

### Acceptance criteria

- No code path writes `requests.status` outside `transition()`. Enforced by a lint rule and a test.
- Every state change has a matching `request_events` row. A test walks every transition in the §4 list.
- `request_events` rejects `UPDATE` and `DELETE` at the database level, verified by a test that attempts both.
- **There is no path to `Approved` that does not pass `FC Review`.** A test walks every row of the transition table and asserts it.
- A mandate draw enters at `FC Review` — never at `Owner Approval`, never at `Approved`. Tested.
- Stage-3 selection is table-driven: a golden-file test asserts `cfo_mode` and `cfo_trigger` for every trigger and every combination of two, including that approval supersedes release.
- A `release`-mode request cannot be rejected; a reserved trigger cannot be disabled or re-moded. Tested per row.
- Changing a threshold does not change the outcome for a request already stamped with an earlier `config_version_id`. Tested by moving the threshold mid-chain.
- Only `ceo` and `cfo` may write `routing_config`; a change without a reason is refused; `config_versions` rejects `UPDATE` and `DELETE`. Tested per role and per operation.
- A cost centre with no `budget_owner_scope` row sends its request to `FC Review` and then to the CFO, never leaving it unassigned. Tested.
- `budget_owner_scope` governs assignment and `budget_lines.owner_id` does not, when the two disagree. Tested.
- A mandate draw at the tolerance boundary matches and one cent beyond it deviates. Tested on both sides, in both directions.
- Tolerance is measured against the mandate amount: four consecutive 4% rises deviate on the second. Tested.
- Each of the six deviation reasons produces `mandate_state = deviated` and names itself. Tested individually.
- A second invoice in the same period deviates rather than drawing twice; a draw released by a cancellation frees the period. Tested as one sequence.
- Two overlapping active mandates for one contractor and currency cannot be created. Tested at the constraint.
- A suspended mandate yields `deviated`, never `none`. Tested.
- Superseding a beneficiary suspends every mandate pointing at it, in the same transaction. Tested.
- A September invoice submitted in October still draws on a mandate that ended 30 September. Tested.
- A mandate match copies cost centre, DDS line and budget line from the mandate and records budget consumption; the FC still sees it, and cannot re-code it. Tested.
- A request with a `new` or `pending_verification` beneficiary reaches `Approved` and stops there until verification completes. Tested as one sequence.
- Only a current Vendor Administrator or activated deputy can write `beneficiaries`; every other role is refused. Tested per role.
- The role cannot be assigned to anyone holding `payment_ops`, `cfo`, or a `budget_owner_scope` row. Tested at assignment.
- A registration without evidence attached is refused. Tested.
- An approved request's financial fields cannot change without voiding the approval. Tested.
- No request reaches any state past `Incomplete` without either a linked invoice or a complete no-invoice record. Tested against every row of the transition table.
- A no-invoice request always reaches `CFO Decision` in approval mode, whatever the amount, category or configuration, and never matches a mandate. Tested.
- A no-invoice reason marked `requires_document` will not submit without a file; one marked `requires_note` will not submit without text. Tested per reason, driven by the flag rather than by the reason code.
- A no-invoice request passes through `Extracting` and leaves it with `beneficiary_status` and `amount_usd` set, with and without a substitute document. Tested both ways.
- The no-invoice route is unavailable above `no_invoice_max_usd`, and a request raised past the cap after the reason was chosen is returned to the requester. Tested on both sides of the cap.
- A `substitute` row satisfies its reason's document requirement and does not satisfy the §4 invoice gate on its own. Tested.
- The submission form pre-selects the requester's default cost centre; an override is accepted with no permission check and sets `cost_centre_source = requester_override`; an FC re-code sets `fc_recode`; a user with no defaults row gets `no_default`. Tested per value.

- Bulk approve on the CFO console refuses a selection spanning two reason groups, and refuses any selection containing a bank-detail change or a mandate deviation. Tested per case.
- A flagged item is excluded from every bulk action on every screen by default, and is actionable only when opened individually. Tested per flag, on all three screens.
- A CFO-set `cfo_payment_date` survives a payment-means change and an approval void-and-redo, and wins over the derived `expected_payment_date`. Tested.
- A no-invoice request to a contractor with an active mandate is marked `mandate_shadow` and shown against that period's draw status. Tested.
- Bulk reject does not exist on any screen. Tested by absence at the API.
- A bulk release of N requests writes N events with N snapshots and one shared `bulk_action_id`. Tested.
- `budgeted_declared` and `business_need` are never populated by extraction. Enforced by a test over the extraction output schema.
- Every extracted field writes a `request_field_provenance` row carrying both the extracted and the final value. Tested.
- A request whose invoice bank details differ from the contractor's active beneficiary always reaches `CFO Decision` in approval mode, whatever the rest of the configuration says. Tested.
- A beneficiary's bank details cannot be edited in place; a change creates a superseding row requiring a second verifier. Tested.
- A payment instruction validates against its rail before `Payment Ready`, with IBAN, NRB and ABA checksum cases covered by fixtures.
- A generated `pain.001` file validates against the ISO 20022 XSD, and its control sum and instruction count match the batch.
- Re-exporting an instruction already carrying `exported_at` requires an explicit override. Tested.
- A request cannot leave `Payment Ready` or `On Hold` for `Awaiting Confirmation` once its instruction is exported or any amount is paid. Tested on all four combinations of the two guards.
- A void before export supersedes the payment instruction rather than deleting it, and a re-approval builds a new active one. The partial unique index holds across both. Tested.
- Slack downtime loses no notification and rolls back no transition. Tested by failing the dispatcher.
- Bulk approval writes one event per request, each with its own snapshot, sharing one `bulk_action_id`.
- `requests.amount_paid` always equals the sum of its `payments` rows. Enforced by a constraint or a tested invariant.
- Every screen works for a user holding exactly one role, with no role reading data outside its scope.
- The `vendor_admin` / `payment_ops` / `cfo` / `budget_owner` exclusions and the `payment_ops` / `budget_owner` exclusion are refused at assignment. Tested per pair.
