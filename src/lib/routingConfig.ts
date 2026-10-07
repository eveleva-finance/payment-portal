// Phase 3 (demo slice): §3's routing_config — the threshold table the CEO
// and CFO maintain through the portal (/routing-config), with a mandatory
// reason on every edit and an append-only config_versions diff log (see
// prisma/schema.prisma and the ConfigVersion model). This demo has no
// stage_triggers table and no CFO Decision stage yet (§5 stage 3 isn't
// built), so most of these values have no reader yet — only
// `vendor_two_verifier_threshold_usd` is actually consumed today, replacing
// the constant roles.ts used to hardcode. Wiring the rest into the
// approval chain (stage_triggers, SLA/escalation, mandates, the no-invoice
// route) is later Phase 3 work, not part of this slice.

import { Prisma } from '@prisma/client';
import { prisma } from './db';
import { isRoutingConfigEditor } from './roles';

export type ConfigValueType = 'number' | 'number_or_null' | 'number_list' | 'string_list';

export interface ConfigKeyDef {
  key: string;
  type: ConfigValueType;
  label: string;
  description: string;
  seeded: Prisma.JsonValue;
}

export const ROUTING_CONFIG_KEYS: ConfigKeyDef[] = [
  {
    key: 'cfo_release_threshold_usd',
    type: 'number',
    label: 'CFO release threshold (USD)',
    description: 'At or above this amount, the CFO releases the payment rather than the FC alone (§5 stage 3).',
    seeded: 10000,
  },
  {
    key: 'cfo_approval_threshold_usd',
    type: 'number_or_null',
    label: 'CFO approval threshold (USD)',
    description:
      'At or above this amount, the CFO approves rather than releases. Leave unset (null) to switch this trigger off.',
    seeded: null,
  },
  {
    key: 'cfo_approval_categories',
    type: 'string_list',
    label: 'Cost centres always requiring CFO approval',
    description: 'Comma-separated department names. Matched regardless of amount.',
    seeded: ['Legal'],
  },
  {
    key: 'cfo_release_categories',
    type: 'string_list',
    label: 'Cost centres always requiring CFO release',
    description: 'Comma-separated department names. Matched regardless of amount.',
    seeded: [],
  },
  {
    key: 'owner_sla_hours',
    type: 'number',
    label: 'Owner Approval SLA (hours)',
    description: 'How long a budget owner has to act before the request escalates.',
    seeded: 24,
  },
  {
    key: 'fc_sla_hours',
    type: 'number',
    label: 'FC Review SLA (hours)',
    description: '',
    seeded: 24,
  },
  {
    key: 'cfo_release_sla_hours',
    type: 'number',
    label: 'CFO release SLA (hours)',
    description: '',
    seeded: 24,
  },
  {
    key: 'cfo_approval_sla_hours',
    type: 'number',
    label: 'CFO approval SLA (hours)',
    description: '',
    seeded: 48,
  },
  {
    key: 'blocker_sla_hours',
    type: 'number',
    label: 'Blocker-urgency SLA (hours)',
    description: 'Overrides every stage SLA above when a request is flagged urgency = blocker.',
    seeded: 4,
  },
  {
    key: 'mandate_default_tolerance_pct',
    type: 'number',
    label: 'Mandate default tolerance (%)',
    description: 'Default variance a mandate draw may deviate by before it counts as deviated.',
    seeded: 5,
  },
  {
    key: 'mandate_max_duration_months',
    type: 'number',
    label: 'Mandate max duration (months)',
    description: 'Longest a mandate may run before it needs re-approval.',
    seeded: 12,
  },
  {
    key: 'vendor_two_verifier_threshold_usd',
    type: 'number',
    label: 'Vendor second-verifier threshold (USD)',
    description: 'Above this, a new or changed beneficiary needs a second verifier and a callback (§6a).',
    seeded: 10000,
  },
  {
    key: 'no_invoice_max_usd',
    type: 'number',
    label: 'No-invoice route cap (USD)',
    description: 'Hard ceiling on the no-invoice route (§9a). Above it the route is unavailable.',
    seeded: 1000,
  },
  {
    key: 'invoice_reminder_hours',
    type: 'number_list',
    label: 'Invoice reminder schedule (hours)',
    description: 'Comma-separated hours after which an unconfirmed request is reminded.',
    seeded: [24, 48],
  },
  {
    key: 'invoice_autocancel_days',
    type: 'number',
    label: 'Invoice auto-cancel (days)',
    description: 'A request still unconfirmed after this many days is cancelled automatically.',
    seeded: 14,
  },
];

export function findKeyDef(key: string): ConfigKeyDef | undefined {
  return ROUTING_CONFIG_KEYS.find((k) => k.key === key);
}

export class ConfigEditError extends Error {}

export interface ResolvedConfigRow extends ConfigKeyDef {
  value: Prisma.JsonValue;
  updatedBy: string | null;
  updatedAt: string | null;
}

// Every key has a global row once seeded; a row missing entirely (e.g. a
// fresh database before the seed script has run) falls back to its seeded
// default so the admin screen never shows a blank value.
export async function listConfig(): Promise<ResolvedConfigRow[]> {
  const rows = await prisma.routingConfig.findMany();
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return ROUTING_CONFIG_KEYS.map((def) => {
    const row = byKey.get(def.key);
    return {
      ...def,
      value: row ? row.value : def.seeded,
      updatedBy: row?.updatedBy ?? null,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  });
}

export async function getConfigValue<T = unknown>(key: string): Promise<T> {
  const row = await prisma.routingConfig.findUnique({ where: { key } });
  if (row) return row.value as T;
  const def = findKeyDef(key);
  return (def?.seeded ?? null) as T;
}

function validateValue(def: ConfigKeyDef, value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  switch (def.type) {
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new ConfigEditError(`"${def.label}" must be a number`);
      }
      return value;
    case 'number_or_null':
      if (value === null) return Prisma.JsonNull;
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new ConfigEditError(`"${def.label}" must be a number, or null to switch it off`);
      }
      return value;
    case 'string_list':
      if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
        throw new ConfigEditError(`"${def.label}" must be a list of names`);
      }
      return value;
    case 'number_list':
      if (!Array.isArray(value) || !value.every((v) => typeof v === 'number' && Number.isFinite(v))) {
        throw new ConfigEditError(`"${def.label}" must be a list of numbers`);
      }
      return value;
  }
}

export interface ConfigChangeSet {
  [key: string]: unknown;
}

// §3: "a reason is mandatory, and the change is refused without one" and
// "config_versions is append-only" — every call writes exactly one new
// ConfigVersion row alongside the updated routing_config rows, in one
// transaction. This demo skips the design's "notifies the other of the
// two, plus the FC, immediately" (no notification system exists at all
// here — see README's scope cuts).
export async function updateConfig(actor: string, reason: string, changes: ConfigChangeSet) {
  const trimmedActor = actor.trim();
  if (!trimmedActor) throw new ConfigEditError('Enter your name');
  if (!isRoutingConfigEditor(trimmedActor)) {
    throw new ConfigEditError(`"${trimmedActor}" is not a recognized CEO or CFO — routing_config is theirs alone to edit`);
  }
  const trimmedReason = reason.trim();
  if (!trimmedReason) throw new ConfigEditError('A reason is required for every change (§3)');

  const keys = Object.keys(changes);
  if (!keys.length) throw new ConfigEditError('No changes submitted');
  for (const key of keys) {
    if (!findKeyDef(key)) throw new ConfigEditError(`Unknown config key "${key}"`);
  }

  return prisma.$transaction(async (tx) => {
    const diff: Record<string, { from: Prisma.JsonValue; to: Prisma.JsonValue }> = {};
    for (const key of keys) {
      const def = findKeyDef(key)!;
      const nextValue = validateValue(def, changes[key]);
      const existing = await tx.routingConfig.findUnique({ where: { key } });
      const fromValue: Prisma.JsonValue = existing ? existing.value : def.seeded;
      await tx.routingConfig.upsert({
        where: { key },
        create: { key, value: nextValue, updatedBy: trimmedActor },
        update: { value: nextValue, updatedBy: trimmedActor },
      });
      diff[key] = { from: fromValue, to: nextValue === Prisma.JsonNull ? null : (nextValue as Prisma.JsonValue) };
    }
    const version = await tx.configVersion.create({
      data: { changedBy: trimmedActor, reason: trimmedReason, diff: diff as unknown as Prisma.InputJsonValue },
    });
    return version;
  });
}
