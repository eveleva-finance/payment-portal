import { prisma } from '@/lib/db';
import { formatDateTime } from '@/lib/labels';
import CostCentreForm from '@/components/CostCentreForm';

export const dynamic = 'force-dynamic';

export default async function CostCentresPage() {
  const costCentres = await prisma.costCentre.findMany({ orderBy: { name: 'asc' } });

  return (
    <>
      <h1>Cost Centres</h1>
      <p className="lead">
        The budget-owner ↔ cost-centre mapping (§5). Every department here names the one person who owns its
        spend. Wiring a request to a cost centre and adding the owner-approval step ahead of FC Review is a later
        step — for now this is just the register, maintained here instead of in code.
      </p>

      <section className="panel panel-form">
        <h2>Add a department</h2>
        <CostCentreForm />
      </section>

      <section className="panel">
        <h2>All departments</h2>
        {costCentres.length === 0 ? (
          <div className="empty-state">No departments yet — add one above.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Department</th>
                <th>Budget owner</th>
                <th>Status</th>
                <th>Added</th>
              </tr>
            </thead>
            <tbody>
              {costCentres.map((cc) => (
                <tr key={cc.id}>
                  <td>{cc.name}</td>
                  <td>{cc.ownerName}</td>
                  <td>
                    <span className={`status-pill ${cc.active ? 'status-APPROVED' : 'status-REJECTED'}`}>
                      {cc.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="muted">{formatDateTime(cc.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
