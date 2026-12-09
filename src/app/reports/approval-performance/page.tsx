import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { approvalPerformance, formatDuration, reportFilterOptions, reportFilters, reportPeriod } from '@/lib/reports';
import ReportFilters from '@/components/ReportFilters';

export const dynamic = 'force-dynamic';

const dur = (ms: number | null) => (ms === null ? '—' : formatDuration(ms));

export default async function ApprovalPerformancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole(['FINANCIAL_CONTROLLER', 'CFO', 'DEPUTY_CFO', 'CEO', 'SUPER_ADMIN']);
  const params = await searchParams;
  const period = reportPeriod({ from: params.from as string | undefined, to: params.to as string | undefined });
  const filters = reportFilters(params);
  const { stages, people } = await approvalPerformance(period, filters);
  const options = await reportFilterOptions();

  return (
    <>
      <p className="breadcrumb">
        <Link href="/reports">← All reports</Link>
      </p>
      <h1>Approval Performance</h1>
      <p className="lead">
        Time each request spent at each stage, from the moment it arrived there to the decision that moved it on. Counts
        cover decisions made in the period; &ldquo;Waiting now&rdquo; is as of today. Times are calendar time, weekends
        included.
      </p>
      <ReportFilters
        report="approval-performance"
        from={period.from}
        to={period.to}
        initial={filters}
        options={options}
      />

      <section className="panel">
        <h2>By stage</h2>
        <table className="report-table">
          <thead>
            <tr>
              <th>Stage</th>
              <th className="num">Decided</th>
              <th className="num">Moved on</th>
              <th className="num">Returned</th>
              <th className="num">Rejected</th>
              <th className="num">Average</th>
              <th className="num">Median</th>
              <th className="num">Longest</th>
              <th className="num">Waiting now</th>
              <th className="num">Oldest waiting</th>
            </tr>
          </thead>
          <tbody>
            {stages.map((s) => (
              <tr key={s.key}>
                <td>
                  {s.label}
                  <div className="muted small">{s.who}</div>
                </td>
                <td className="num">{s.completed}</td>
                <td className="num">{s.forward}</td>
                <td className="num">{s.returned || '—'}</td>
                <td className="num">{s.rejected || '—'}</td>
                <td className="num">{dur(s.averageMs)}</td>
                <td className="num">{dur(s.medianMs)}</td>
                <td className="num">{dur(s.longestMs)}</td>
                <td className="num">{s.waitingNow || '—'}</td>
                <td className="num">{dur(s.oldestWaitingMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <h2>By person</h2>
        {people.length === 0 ? (
          <div className="empty-state">No approval or payment decisions in this period.</div>
        ) : (
          <table className="report-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Stage</th>
                <th className="num">Decisions</th>
                <th className="num">Average time to decide</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={`${p.actor}-${p.stage}`}>
                  <td>{p.actor}</td>
                  <td>{p.stage}</td>
                  <td className="num">{p.decisions}</td>
                  <td className="num">{formatDuration(p.averageMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
