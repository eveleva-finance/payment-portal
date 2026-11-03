'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { UserRole } from '@prisma/client';
import LoginLinkBox, { type LoginLinkInfo } from './LoginLinkBox';
import RoleFields, { type InviteDepartment } from './RoleFields';

export default function UserInviteForm({
  departments,
  onSuccess,
}: {
  departments: InviteDepartment[];
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('REQUESTER');
  const [costCentreIds, setCostCentreIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<LoginLinkInfo | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, role, costCentreIds: role === 'BUDGET_OWNER' ? costCentreIds : [] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to invite this user');
      setEmail('');
      setName('');
      setRole('REQUESTER');
      setCostCentreIds([]);
      setLink({ loginUrl: data.loginUrl, purpose: data.purpose, emailed: data.emailed, emailError: data.emailError });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  if (link) {
    return (
      <div>
        <LoginLinkBox info={link} />
        <div className="actions">
          <button
            type="button"
            className="primary"
            onClick={() => {
              setLink(null);
              onSuccess?.();
            }}
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="error-banner">{error}</div>}
      <p className="hint">
        They get an invitation email with a link to choose their password (valid 7 days). Until they do, they show
        as &quot;Invited&quot;.
      </p>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="ui-email">Email</label>
          <input id="ui-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
        </div>
        <div className="field-row">
          <label htmlFor="ui-name">Name</label>
          <input id="ui-name" type="text" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      </div>
      <RoleFields
        idPrefix="ui"
        role={role}
        onRole={setRole}
        departments={departments}
        costCentreIds={costCentreIds}
        onCostCentreIds={setCostCentreIds}
      />
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Inviting…' : 'Invite user'}
        </button>
      </div>
    </form>
  );
}
