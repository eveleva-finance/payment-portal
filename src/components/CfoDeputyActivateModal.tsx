'use client';

import { useState } from 'react';
import Modal from './Modal';
import CfoDeputyForm from './CfoDeputyForm';

export default function CfoDeputyActivateModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        + Activate deputy
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="CFO deputy">
        <CfoDeputyForm onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
