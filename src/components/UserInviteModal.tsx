'use client';

import { useState } from 'react';
import Modal from './Modal';
import UserInviteForm from './UserInviteForm';

export default function UserInviteModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        + Invite user
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Invite a user">
        {open && <UserInviteForm onSuccess={() => setOpen(false)} />}
      </Modal>
    </>
  );
}
