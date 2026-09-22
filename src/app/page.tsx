import Link from 'next/link';
import { prisma } from '@/lib/db';
import { STATUS_LABELS, formatMoney, formatDateTime } from '@/lib/labels';
import UploadForm from '@/components/UploadForm';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const requests = await prisma.paymentRequest.findMany({ orderBy: { number: 'desc' } });

  return (
    <>
      <h1>Заявки на оплату</h1>
      <p className="lead">
        Демо Фазы 1: загрузка PDF-счёта → автозаполнение полей → проверка и подтверждение → статусы до Approved →
        журнал действий.
      </p>

      <section className="panel">
        <h2>Новая заявка</h2>
        <UploadForm />
      </section>

      <section className="panel">
        <h2>Все заявки</h2>
        {requests.length === 0 ? (
          <div className="empty-state">Заявок пока нет — загрузите первый счёт выше.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>№</th>
                <th>Поставщик</th>
                <th>Сумма</th>
                <th>Статус</th>
                <th>Заявитель</th>
                <th>Обновлено</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <RequestRow key={r.id} request={r} />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function RequestRow({
  request,
}: {
  request: Awaited<ReturnType<typeof prisma.paymentRequest.findMany>>[number];
}) {
  return (
    <tr>
      <td>
        <Link href={`/requests/${request.id}`}>№{request.number}</Link>
      </td>
      <td>{request.vendorName ?? <span className="muted">—</span>}</td>
      <td>{formatMoney(request.amount?.toString(), request.currency)}</td>
      <td>
        <span className={`status-pill status-${request.status}`}>{STATUS_LABELS[request.status]}</span>
      </td>
      <td>{request.requesterName}</td>
      <td>{formatDateTime(request.updatedAt)}</td>
    </tr>
  );
}
