import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { formatDate, formatDateTime } from '@/lib/labels';

export const dynamic = 'force-dynamic';

const MANDATE_STATUS: Record<string, string> = {
  PENDING_CFO: 'waiting for CFO',
  ACTIVE: 'active',
  SUSPENDED: 'suspended',
};

// Read-only view of the beneficiary registry (src/lib/beneficiary.ts):
// every vendor a request has been confirmed for, with the bank details on
// file and who verified them. Records are created and verified only through
// requests — there's no editing here, same as the registry itself, where
// changed bank details supersede a record instead of editing it.
export default async function BeneficiariesPage({ searchParams }: { searchParams: Promise<{ replaced?: string }> }) {
  await requireUser();
  const showReplaced = (await searchParams).replaced === '1';

  const [beneficiaries, replacedCount, requestCounts] = await Promise.all([
    prisma.beneficiary.findMany({
      where: showReplaced ? {} : { active: true },
      orderBy: [{ vendorName: 'asc' }, { createdAt: 'desc' }],
      include: { mandates: { select: { id: true, name: true, status: true } } },
    }),
    prisma.beneficiary.count({ where: { active: false } }),
    prisma.beneficiary.findMany({ select: { vendorKey: true, _count: { select: { requests: true } } } }),
  ]);
  // Requests per vendor, across all its bank-detail records — the same set
  // the "Requests" link opens (the list searched by vendor name).
  const requestsByVendor = new Map<string, number>();
  for (const r of requestCounts) {
    requestsByVendor.set(r.vendorKey, (requestsByVendor.get(r.vendorKey) ?? 0) + r._count.requests);
  }

  return (
    <>
      <h1>Beneficiaries</h1>
      <p className="lead">
        Every vendor a request has been confirmed for, with the bank details on file. A vendor appears here when the
        first request for it is confirmed. Changed bank details are never edited in place — they replace the record with
        a new one that has to be verified again.
      </p>

      <section className="panel sticky-list">
        <div className="panel-head">
          <h2>All beneficiaries</h2>
          {replacedCount > 0 && (
            <Link href={showReplaced ? '/beneficiaries' : '/beneficiaries?replaced=1'}>
              {showReplaced ? 'Hide replaced bank details' : `Show replaced bank details (${replacedCount})`}
            </Link>
          )}
        </div>
        {beneficiaries.length === 0 ? (
          <div className="empty-state">No beneficiaries yet — one is added when a request is confirmed.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Vendor</th>
                <th>Bank details</th>
                <th>Verification</th>
                <th>Mandates</th>
                <th>Requests</th>
                <th>Added</th>
              </tr>
            </thead>
            <tbody>
              {beneficiaries.map((b) => (
                <tr key={b.id} className={b.active ? undefined : 'muted'}>
                  <td>{b.vendorName}</td>
                  <td className="mono">
                    {b.iban && <div>IBAN {b.iban}</div>}
                    {b.accountNumber && <div>Acct {b.accountNumber}</div>}
                    {(b.swift || b.bankCode) && <div>{[b.swift, b.bankCode].filter(Boolean).join(' · ')}</div>}
                    {b.bankName && <div className="muted">{b.bankName}</div>}
                    {!b.iban && !b.accountNumber && <span className="muted">—</span>}
                  </td>
                  <td>
                    {!b.active ? (
                      <span className="status-pill status-EXTRACTING">Replaced</span>
                    ) : b.verified ? (
                      <span className="status-pill status-APPROVED">✓ Verified</span>
                    ) : (
                      <span className="status-pill status-FC_REVIEW">Not verified</span>
                    )}
                    {b.verified && (
                      <div className="hint">
                        by {b.verifiedBy}, {formatDateTime(b.verifiedAt)}
                        {b.secondVerifiedBy && (
                          <>
                            <br />
                            2nd: {b.secondVerifiedBy}, {formatDateTime(b.secondVerifiedAt)}
                          </>
                        )}
                      </div>
                    )}
                  </td>
                  <td>
                    {b.mandates.length ? (
                      b.mandates.map((m) => (
                        <div key={m.id}>
                          <Link href="/mandates">{m.name}</Link>{' '}
                          <span className="muted">({MANDATE_STATUS[m.status] ?? m.status})</span>
                        </div>
                      ))
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    <Link href={`/?q=${encodeURIComponent(b.vendorName)}`}>
                      {requestsByVendor.get(b.vendorKey) ?? 0}
                    </Link>
                  </td>
                  <td className="muted">{formatDate(b.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
