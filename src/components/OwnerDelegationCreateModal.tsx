'use client';

import { useState } from 'react';
import Modal from './Modal';
import OwnerDelegationForm, { type OwnerDelegationFormCostCentre, type DelegateOption } from './OwnerDelegationForm';

export default function OwnerDelegationCreateModal({
  costCentres,
  delegates,
}: {
  costCentres: OwnerDelegationFormCostCentre[];
  delegates: DelegateOption[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        + Delegate
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Budget owner delegation">
        <OwnerDelegationForm costCentres={costCentres} delegates={delegates} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
