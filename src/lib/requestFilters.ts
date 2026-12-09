// The Requests list's filters as a Prisma condition — shared by the list
// (src/app/page.tsx) and the reports (src/lib/reports.ts), so both filter
// the same way. Every field is optional; an empty one doesn't filter.

import type { Prisma } from '@prisma/client';
import type { RequestFilterValues } from '@/components/RequestFilters';

export type RequestFilterInput = Partial<RequestFilterValues>;

function amountParam(value: string | undefined): number | null {
  if (!value?.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function dateParam(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Everything except the status tab. Dates are whole UTC days — a demo
// simplification; there's no per-user time zone.
export function requestFilterWhere(f: RequestFilterInput): Prisma.PaymentRequestWhereInput {
  const and: Prisma.PaymentRequestWhereInput[] = [];

  const q = (f.q ?? '').trim().replace(/^#/, '');
  if (q) {
    const or: Prisma.PaymentRequestWhereInput[] = [
      { vendorName: { contains: q, mode: 'insensitive' } },
      { invoiceNumber: { contains: q, mode: 'insensitive' } },
    ];
    if (/^\d{1,9}$/.test(q)) or.push({ number: Number(q) });
    and.push({ OR: or });
  }
  if (f.requester) and.push({ requesterName: f.requester });
  if (f.costCentre) and.push({ costCentreId: f.costCentre });
  if (f.payerEntity) and.push({ payerEntityId: f.payerEntity });
  if (f.currency) and.push({ currency: f.currency });
  if (f.noInvoice === '1') and.push({ noInvoice: true });

  const exact = amountParam(f.amount);
  const min = amountParam(f.amountMin);
  const max = amountParam(f.amountMax);
  if (exact !== null) and.push({ amount: exact });
  else if (min !== null || max !== null) {
    and.push({
      amount: {
        ...(min !== null && { gte: min }),
        ...(max !== null && { lte: max }),
      },
    });
  }

  const from = dateParam(f.from);
  const to = dateParam(f.to);
  if (from || to) {
    const toExclusive = to && new Date(to.getTime() + 24 * 60 * 60 * 1000);
    and.push({
      createdAt: {
        ...(from && { gte: from }),
        ...(toExclusive && { lt: toExclusive }),
      },
    });
  }

  // Payment date, as in the list's column: the day it was paid, or — while
  // to be paid — the day it's scheduled for. Stored as @db.Date, so the
  // range is plain calendar days.
  const payFrom = dateParam(f.payFrom);
  const payTo = dateParam(f.payTo);
  if (payFrom || payTo) {
    const range = { ...(payFrom && { gte: payFrom }), ...(payTo && { lte: payTo }) };
    and.push({
      OR: [
        { paymentStatus: 'PAID', paidOn: range },
        { paymentStatus: 'TO_BE_PAID', payOn: range },
      ],
    });
  }

  return and.length ? { AND: and } : {};
}
