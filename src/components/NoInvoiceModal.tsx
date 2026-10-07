'use client';

import { useState } from 'react';
import Modal from './Modal';
import NoInvoiceForm from './NoInvoiceForm';

export default function NoInvoiceModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        No invoice? (§9a)
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="No invoice (§9a)">
        <NoInvoiceForm onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
