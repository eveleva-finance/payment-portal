'use client';

import { useState } from 'react';
import Modal from './Modal';
import OwnerDelegationForm, { type OwnerDelegationFormCostCentre } from './OwnerDelegationForm';

export default function OwnerDelegationCreateModal({ costCentres }: { costCentres: OwnerDelegationFormCostCentre[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        + Delegate
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Budget owner delegation">
        <OwnerDelegationForm costCentres={costCentres} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
