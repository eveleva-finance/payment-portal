'use client';

import { useState } from 'react';
import Modal from './Modal';
import NoInvoiceForm from './NoInvoiceForm';

export default function NoInvoiceModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="outline" onClick={() => setOpen(true)}>
        No invoice
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="No invoice">
        <NoInvoiceForm onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
