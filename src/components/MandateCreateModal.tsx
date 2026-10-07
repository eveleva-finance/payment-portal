'use client';

import { useState } from 'react';
import Modal from './Modal';
import MandateForm, { type MandateFormCostCentre } from './MandateForm';

export default function MandateCreateModal({ costCentres }: { costCentres: MandateFormCostCentre[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        + Create mandate
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Create a mandate">
        <MandateForm costCentres={costCentres} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
