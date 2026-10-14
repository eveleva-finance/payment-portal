'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ROLE_LABELS } from '@/lib/userRoles';
import type { UserRole } from '@prisma/client';

export default function SignedInAs({ name, role }: { name: string; role: UserRole }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    setBusy(true);
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="signed-in-as">
      <div>
        <div className="signed-in-name">{name}</div>
        <Link href="/account" className="signed-in-role">
          {ROLE_LABELS[role]} · Account
        </Link>
      </div>
      <button type="button" className="secondary" onClick={handleLogout} disabled={busy}>
        {busy ? '…' : 'Log out'}
      </button>
    </div>
  );
}
