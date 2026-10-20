'use client';

import { useState } from 'react';
import Modal from './Modal';
import CostCentreForm, { type BudgetOwnerOption } from './CostCentreForm';

export default function CostCentreCreateModal({ budgetOwners }: { budgetOwners: BudgetOwnerOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        + Add department
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add a department">
        <CostCentreForm budgetOwners={budgetOwners} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
