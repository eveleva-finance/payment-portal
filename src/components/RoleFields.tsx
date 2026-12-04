'use client';

import type { UserRole } from '@prisma/client';
import { USER_ROLES, ROLE_LABELS, ROLE_DESCRIPTIONS } from '@/lib/userRoles';

export interface InviteDepartment {
  id: string;
  name: string;
  ownerName: string | null;
  ownerHasAccount: boolean;
}

// The role dropdown with what the chosen role can do right under it, plus
// — for a Budget Owner, in "Edit role" — the departments to hand them. The
// invite form passes no departments and asks for one cost centre itself.
export default function RoleFields({
  idPrefix,
  role,
  onRole,
  departments,
  costCentreIds,
  onCostCentreIds,
}: {
  idPrefix: string;
  role: UserRole;
  onRole: (role: UserRole) => void;
  departments?: InviteDepartment[];
  costCentreIds?: string[];
  onCostCentreIds?: (ids: string[]) => void;
}) {
  return (
    <>
      <div className="field-row">
        <label htmlFor={`${idPrefix}-role`}>Role</label>
        <select id={`${idPrefix}-role`} value={role} onChange={(e) => onRole(e.target.value as UserRole)}>
          {USER_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <p className="hint">{ROLE_DESCRIPTIONS[role]}</p>
      </div>
      {role === 'BUDGET_OWNER' && departments && costCentreIds && onCostCentreIds && (
        <div className="field-row">
          <label>Departments they own — they approve these departments&apos; requests</label>
          {departments.length === 0 && <p className="hint">No departments yet — add them at Cost Centres.</p>}
          {departments.map((d) => (
            <label key={d.id} className="checkbox-row">
              <input
                type="checkbox"
                checked={costCentreIds.includes(d.id)}
                onChange={(e) =>
                  onCostCentreIds(e.target.checked ? [...costCentreIds, d.id] : costCentreIds.filter((id) => id !== d.id))
                }
              />
              {d.name}
              <span className="muted">
                {' '}
                {d.ownerName ? (
                  <>
                    — now {d.ownerName}
                    {d.ownerHasAccount ? '' : ' (no account)'}
                  </>
                ) : (
                  '— no owner now'
                )}
              </span>
            </label>
          ))}
          <p className="hint">
            Ticking a department makes this person its owner instead of the current one. You can also change it later
            at Cost Centres.
          </p>
        </div>
      )}
    </>
  );
}
