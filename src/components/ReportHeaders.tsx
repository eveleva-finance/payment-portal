import ColumnFilter from './ColumnFilter';
import type { ColumnHeader } from '@/lib/columnFilters';

// A report table's header row: every column with its filter. Number
// columns are right-aligned, like their cells.
export default function ReportHeaders({ headers }: { headers: ColumnHeader[] }) {
  return (
    <tr>
      {headers.map((h, i) => (
        <th key={h.key} className={h.kind === 'number' ? 'num' : undefined}>
          <ColumnFilter header={h} align={h.kind === 'number' || i >= headers.length - 2 ? 'right' : 'left'} />
        </th>
      ))}
    </tr>
  );
}
