'use client';

import { useState } from 'react';
import Modal from './Modal';
import CostCentreForm from './CostCentreForm';

export default function CostCentreCreateModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        + Add department
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add a department">
        <CostCentreForm onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
