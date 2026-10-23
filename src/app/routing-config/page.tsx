import { prisma } from '@/lib/db';
import { listConfig } from '@/lib/routingConfig';
import { formatDateTime } from '@/lib/labels';
import RoutingConfigForm from '@/components/RoutingConfigForm';
import { requireUser } from '@/lib/auth';
import { isCeoOrCfo } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export default async function RoutingConfigPage() {
  const me = await requireUser();
  const [config, history] = await Promise.all([
    listConfig(),
    prisma.configVersion.findMany({ orderBy: { id: 'desc' }, take: 20 }),
  ]);

  return (
    <>
      <h1>Thresholds &amp; Routing Config</h1>
      <p className="lead">
        §3&apos;s <code>routing_config</code> — editable by the CEO and the CFO and by nobody else, with a reason
        required on every change. Most of these keys have no reader yet (the CFO Decision stage, SLAs, mandates and
        the no-invoice route are later Phase 3 work) — this is the configuration surface itself, seeded from the
        design doc&apos;s default values.
      </p>

      <section className="panel panel-form">
        <h2>Current values</h2>
        <RoutingConfigForm config={config} canEdit={isCeoOrCfo(me)} />
      </section>

      <section className="panel">
        <h2>Change history</h2>
        {history.length === 0 ? (
          <div className="empty-state">No changes recorded yet.</div>
        ) : (
          <ul className="journal">
            {history.map((v) => (
              <li key={v.id}>
                <div>
                  <strong>v{v.id}</strong> — {v.reason}
                </div>
                <div className="meta">
                  {v.changedBy} · {formatDateTime(v.changedAt)}
                </div>
                <div className="comment mono">{JSON.stringify(v.diff)}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
