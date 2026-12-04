'use client';

import { useState } from 'react';
import Modal from './Modal';
import CostCentreForm, { type BudgetOwnerOption } from './CostCentreForm';

export default function CostCentreCreateModal({
  budgetOwners,
  suggestions,
}: {
  budgetOwners: BudgetOwnerOption[];
  suggestions: string[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        + Add department
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add a department">
        <CostCentreForm budgetOwners={budgetOwners} suggestions={suggestions} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
