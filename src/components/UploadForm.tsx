'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function UploadForm() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [requesterName, setRequesterName] = useState('Демо-заявитель');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Выберите PDF-файл счёта');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set('file', file);
      form.set('requesterName', requesterName);
      const res = await fetch('/api/requests', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Не удалось загрузить счёт');
      router.push(`/requests/${data.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Неизвестная ошибка');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="error-banner">{error}</div>}
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="requesterName">Заявитель</label>
          <input
            id="requesterName"
            type="text"
            value={requesterName}
            onChange={(e) => setRequesterName(e.target.value)}
          />
        </div>
        <div className="field-row">
          <label htmlFor="file">PDF-счёт</label>
          <input id="file" type="file" accept="application/pdf" ref={fileRef} />
        </div>
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Загрузка и распознавание…' : 'Загрузить счёт'}
        </button>
      </div>
      <p className="hint">
        Система прочитает текстовый слой PDF и сама заполнит сумму, валюту, поставщика и банковские реквизиты —
        дальше вы их проверяете на следующем экране.
      </p>
    </form>
  );
}
