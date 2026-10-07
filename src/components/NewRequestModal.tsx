'use client';

import { useState } from 'react';
import Modal from './Modal';
import UploadForm from './UploadForm';

export default function NewRequestModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        + New Request
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="New Request">
        <UploadForm onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
