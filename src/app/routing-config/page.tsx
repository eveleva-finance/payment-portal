import { prisma } from '@/lib/db';
import { listConfig } from '@/lib/routingConfig';
import { formatDateTime } from '@/lib/labels';
import RoutingConfigForm from '@/components/RoutingConfigForm';
import { requireRole } from '@/lib/auth';
import { ROUTING_CONFIG_ROLES } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export default async function RoutingConfigPage() {
  await requireRole([...ROUTING_CONFIG_ROLES]);
  const [config, history] = await Promise.all([
    listConfig(),
    prisma.configVersion.findMany({ orderBy: { id: 'desc' }, take: 20 }),
  ]);

  return (
    <>
      <h1>Thresholds &amp; Routing Config</h1>
      <p className="lead">
        The amounts and rules that decide where a request goes — for example, from which amount the CFO has to
        decide. Only the CEO, the CFO and the Super Admin see and change them, and every change needs a reason.
      </p>

      <section className="panel panel-form sticky-list">
        <h2>Current values</h2>
        <RoutingConfigForm config={config} canEdit />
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
