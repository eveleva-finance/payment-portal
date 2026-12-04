'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { UserRole } from '@prisma/client';
import LoginLinkBox, { type LoginLinkInfo } from './LoginLinkBox';
import RoleFields from './RoleFields';

// A cost centre the invite form suggests: an existing one (its owner, or
// null if it has none) or a suggested name that inviting would create.
export interface InviteCostCentre {
  name: string;
  ownerName: string | null;
  exists: boolean;
}

export default function UserInviteForm({
  costCentres,
  onSuccess,
}: {
  costCentres: InviteCostCentre[];
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('REQUESTER');
  const [costCentre, setCostCentre] = useState('');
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
        body: JSON.stringify({ email, name, role, costCentreName: role === 'BUDGET_OWNER' ? costCentre : '' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to invite this user');
      setEmail('');
      setName('');
      setRole('REQUESTER');
      setCostCentre('');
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
      <RoleFields idPrefix="ui" role={role} onRole={setRole} />
      {role === 'BUDGET_OWNER' && (
        <div className="field-row">
          <label htmlFor="ui-cost-centre">Cost centre</label>
          <input
            id="ui-cost-centre"
            type="text"
            list="ui-cost-centre-options"
            value={costCentre}
            onChange={(e) => setCostCentre(e.target.value)}
            placeholder="Choose from the list or type a new one"
            autoComplete="off"
            maxLength={80}
          />
          <datalist id="ui-cost-centre-options">
            {costCentres.map((cc) => (
              <option key={cc.name} value={cc.name} />
            ))}
          </datalist>
          <CostCentreNote costCentres={costCentres} value={costCentre} />
        </div>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Inviting…' : 'Invite user'}
        </button>
      </div>
    </form>
  );
}

// What inviting will do to the cost centre: create it, or hand it over from
// its current owner (same as "Change owner" at Cost Centres).
function CostCentreNote({ costCentres, value }: { costCentres: InviteCostCentre[]; value: string }) {
  const name = value.trim();
  if (!name) return null;
  const match = costCentres.find((cc) => cc.name.toLowerCase() === name.toLowerCase());
  if (!match?.exists) return <p className="hint">A new cost centre &ldquo;{match?.name ?? name}&rdquo; will be created.</p>;
  if (!match.ownerName) return <p className="hint">This person becomes {match.name}&rsquo;s budget owner.</p>;
  return (
    <p className="hint">
      {match.name}&rsquo;s requests will go to this person instead of {match.ownerName}.
    </p>
  );
}
