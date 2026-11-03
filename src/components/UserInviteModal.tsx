'use client';

import { useState } from 'react';
import Modal from './Modal';
import UserInviteForm from './UserInviteForm';
import type { InviteDepartment } from './RoleFields';

export default function UserInviteModal({ departments }: { departments: InviteDepartment[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        + Invite user
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Invite a user">
        {open && <UserInviteForm departments={departments} onSuccess={() => setOpen(false)} />}
      </Modal>
    </>
  );
}
