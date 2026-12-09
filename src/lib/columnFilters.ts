// Excel-style column filters for report tables. A table declares its
// columns — what kind of filter each takes and how to read a row's value —
// and the filters chosen in the headers (src/components/ColumnFilter.tsx)
// arrive as URL params:
//   select  ?<key>=<value>            exact match on the value shown
//   text    ?<key>=<text>             "contains", case-insensitive
//   number  ?<key>Min=&<key>Max=      inclusive range (equal ends = exactly)
//   date    ?<key>From=&<key>To=      YYYY-MM-DD, inclusive
// Rows are filtered in memory: reports cover a period's few hundred
// requests at most.

export type FilterKind = 'select' | 'text' | 'number' | 'date';
export type FilterParams = Record<string, string>;

export interface Column<R> {
  key: string;
  label: string;
  kind: FilterKind;
  value: (row: R) => string | number | null; // dates as YYYY-MM-DD; '' / null = empty
  unit?: string; // shown in a number filter, e.g. "hours"
}

export function paramsOf(column: Pick<Column<unknown>, 'key' | 'kind'>): string[] {
  if (column.kind === 'number') return [`${column.key}Min`, `${column.key}Max`];
  if (column.kind === 'date') return [`${column.key}From`, `${column.key}To`];
  return [column.key];
}

// Every query param as a plain string (repeated params: the first).
export function filterParams(params: Partial<Record<string, string | string[]>>): FilterParams {
  const out: FilterParams = {};
  for (const [k, v] of Object.entries(params)) {
    const one = Array.isArray(v) ? v[0] : v;
    if (typeof one === 'string' && one.trim()) out[k] = one.trim();
  }
  return out;
}

const num = (v: string | undefined) => {
  if (!v) return null;
  const n = Number(v.replace(/[\s,]/g, ''));
  return Number.isFinite(n) ? n : null;
};

function matches<R>(row: R, c: Column<R>, p: FilterParams): boolean {
  const v = c.value(row);
  if (c.kind === 'select') return !p[c.key] || String(v ?? '—') === p[c.key];
  if (c.kind === 'text')
    return (
      !p[c.key] ||
      String(v ?? '')
        .toLowerCase()
        .includes(p[c.key].toLowerCase())
    );
  if (c.kind === 'number') {
    const min = num(p[`${c.key}Min`]);
    const max = num(p[`${c.key}Max`]);
    if (min === null && max === null) return true;
    if (typeof v !== 'number') return false;
    return (min === null || v >= min - 1e-9) && (max === null || v <= max + 1e-9);
  }
  const from = p[`${c.key}From`];
  const to = p[`${c.key}To`];
  if (!from && !to) return true;
  if (typeof v !== 'string' || !v) return false;
  return (!from || v >= from) && (!to || v <= to);
}

export function applyFilters<R>(rows: R[], columns: Column<R>[], p: FilterParams): R[] {
  return rows.filter((row) => columns.every((c) => matches(row, c, p)));
}

// The values a select filter offers: every distinct value in the rows.
export function optionsOf<R>(rows: R[], column: Column<R>): string[] {
  return [...new Set(rows.map((r) => String(column.value(r) ?? '—')))].sort((a, b) => a.localeCompare(b));
}

const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// The filters in force as chips ("Cost centre: IT"), each with the params
// it clears. Columns sharing a key are listed once.
export function chipsFor(columns: Column<never>[], p: FilterParams): { label: string; params: string[] }[] {
  const seen = new Set<string>();
  const chips: { label: string; params: string[] }[] = [];
  for (const c of columns) {
    const keys = paramsOf(c);
    if (seen.has(keys[0]) || !keys.some((k) => p[k])) continue;
    seen.add(keys[0]);
    let text: string;
    if (c.kind === 'number') {
      const [min, max] = [p[keys[0]], p[keys[1]]];
      text = min && min === max ? min : `${min || '…'} – ${max || '…'}`;
      if (c.unit) text += ` ${c.unit}`;
    } else if (c.kind === 'date') {
      text = `${p[keys[0]] ? day(p[keys[0]]) : '…'} – ${p[keys[1]] ? day(p[keys[1]]) : '…'}`;
    } else {
      text = c.kind === 'text' ? `“${p[c.key]}”` : p[c.key];
    }
    chips.push({ label: `${c.label}: ${text}`, params: keys });
  }
  return chips;
}

// What a page hands a header's ColumnFilter: everything but the getter.
export function headerOf<R>(column: Column<R>, rows: R[]) {
  return {
    key: column.key,
    label: column.label,
    kind: column.kind,
    unit: column.unit,
    options: column.kind === 'select' ? optionsOf(rows, column) : undefined,
  };
}
export type ColumnHeader = ReturnType<typeof headerOf>;
