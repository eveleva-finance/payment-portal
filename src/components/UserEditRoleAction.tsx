'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { UserRole } from '@prisma/client';
import Modal from './Modal';
import IconButton from './IconButton';
import RoleFields, { type InviteDepartment } from './RoleFields';

export default function UserEditRoleAction({
  userId,
  userName,
  currentRole,
  departments,
}: {
  userId: string;
  userName: string;
  currentRole: UserRole;
  departments: InviteDepartment[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<UserRole>(currentRole);
  const [costCentreIds, setCostCentreIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Departments they already own are shown ticked and can't be unticked
  // here — taking one away means giving it to someone, at Cost Centres.
  const owned = departments.filter((d) => d.ownerName?.toLowerCase() === userName.toLowerCase());
  const others = departments.filter((d) => !owned.includes(d));

  function show() {
    setRole(currentRole);
    setCostCentreIds([]);
    setError(null);
    setOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, costCentreIds: role === 'BUDGET_OWNER' ? costCentreIds : [] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save');
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <IconButton icon="edit" label="Edit role" onClick={show} />
      <Modal open={open} onClose={() => setOpen(false)} title={`Edit role — ${userName}`}>
        {open && (
          <form onSubmit={save}>
            {error && <div className="error-banner">{error}</div>}
            <RoleFields
              idPrefix={`er-${userId}`}
              role={role}
              onRole={setRole}
              departments={others}
              costCentreIds={costCentreIds}
              onCostCentreIds={setCostCentreIds}
            />
            {role === 'BUDGET_OWNER' && owned.length > 0 && (
              <p className="hint">Already owns: {owned.map((d) => d.name).join(', ')}.</p>
            )}
            <div className="actions">
              <button type="submit" className="primary" disabled={busy}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
