'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ConfigValueType } from '@/lib/routingConfig';
import { formatDateTime } from '@/lib/labels';

interface ConfigRow {
  key: string;
  type: ConfigValueType;
  label: string;
  description: string;
  value: unknown;
  updatedBy: string | null;
  updatedAt: string | null;
}

function toInputString(type: ConfigValueType, value: unknown): string {
  if (value === null || value === undefined) return '';
  if (type === 'string_list' || type === 'number_list') {
    return Array.isArray(value) ? value.join(', ') : '';
  }
  return String(value);
}

function parseInputString(type: ConfigValueType, raw: string): unknown {
  const trimmed = raw.trim();
  switch (type) {
    case 'number': {
      const n = Number(trimmed);
      if (trimmed === '' || Number.isNaN(n)) throw new Error('must be a number');
      return n;
    }
    case 'number_or_null': {
      if (trimmed === '') return null;
      const n = Number(trimmed);
      if (Number.isNaN(n)) throw new Error('must be a number, or left empty for null');
      return n;
    }
    case 'string_list':
      return trimmed
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    case 'number_list':
      return trimmed
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => {
          const n = Number(s);
          if (Number.isNaN(n)) throw new Error('must be a comma-separated list of numbers');
          return n;
        });
  }
}

export default function RoutingConfigForm({ config }: { config: ConfigRow[] }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(config.map((row) => [row.key, toInputString(row.type, row.value)]))
  );
  const [actor, setActor] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const changes: Record<string, unknown> = {};
    try {
      for (const row of config) {
        const raw = values[row.key];
        if (raw === toInputString(row.type, row.value)) continue;
        changes[row.key] = parseInputString(row.type, raw);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid value');
      return;
    }
    if (Object.keys(changes).length === 0) {
      setError('No values were changed');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/routing-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor, reason, changes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save changes');
      setReason('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="error-banner">{error}</div>}
      <table>
        <thead>
          <tr>
            <th>Key</th>
            <th>Value</th>
            <th>Last changed</th>
          </tr>
        </thead>
        <tbody>
          {config.map((row) => (
            <tr key={row.key}>
              <th>
                {row.label}
                <div className="hint">
                  <span className="mono">{row.key}</span>
                  {row.description ? ` — ${row.description}` : ''}
                </div>
              </th>
              <td>
                <input
                  type="text"
                  value={values[row.key]}
                  onChange={(e) => setValues((prev) => ({ ...prev, [row.key]: e.target.value }))}
                />
              </td>
              <td className="muted">
                {row.updatedBy ? (
                  <>
                    {row.updatedBy}
                    <br />
                    {formatDateTime(row.updatedAt)}
                  </>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="rc-actor">Changed by (CEO or CFO)</label>
          <input id="rc-actor" type="text" value={actor} onChange={(e) => setActor(e.target.value)} placeholder="e.g. Dana Whitfield" />
        </div>
        <div className="field-row">
          <label htmlFor="rc-reason">Reason (required)</label>
          <input id="rc-reason" type="text" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
