'use client';

import { useState } from 'react';
import Modal from './Modal';
import MandateForm, { type MandateFormCostCentre } from './MandateForm';
import type { VendorOption } from './VendorPicker';

export default function MandateCreateModal({
  costCentres,
  vendors,
}: {
  costCentres: MandateFormCostCentre[];
  vendors: VendorOption[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        + Create mandate
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Create a mandate">
        <MandateForm costCentres={costCentres} vendors={vendors} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
