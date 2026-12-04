'use client';

import { useState } from 'react';
import Modal from './Modal';
import UserInviteForm from './UserInviteForm';
import type { InviteCostCentre } from './UserInviteForm';

export default function UserInviteModal({ costCentres }: { costCentres: InviteCostCentre[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        + Invite user
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Invite a user">
        {open && <UserInviteForm costCentres={costCentres} onSuccess={() => setOpen(false)} />}
      </Modal>
    </>
  );
}
