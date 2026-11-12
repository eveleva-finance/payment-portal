// Required-field checks for confirming a request — shared by the form
// (src/components/RequestDetail.tsx, so every problem shows under its field
// before anything is sent) and confirm/route.ts (which re-checks on the
// server). Returns one message per field that needs fixing.
import { isValidPurposeCode, requiresPurposeCode } from './purposeCodes';

export type ConfirmField =
  | 'costCentreId'
  | 'vendorName'
  | 'invoiceNumber'
  | 'invoiceDate'
  | 'amount'
  | 'currency'
  | 'vendorIban'
  | 'vendorAccountNumber'
  | 'description'
  | 'purposeCode';

export type ConfirmFieldErrors = Partial<Record<ConfirmField, string>>;

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function validateConfirmFields(body: Record<string, unknown>, noInvoice: boolean): ConfirmFieldErrors {
  const errors: ConfirmFieldErrors = {};

  if (!text(body.costCentreId)) errors.costCentreId = 'Select the cost centre this payment is for';
  if (!text(body.vendorName)) errors.vendorName = 'Enter the vendor';

  // A no-invoice request has no invoice number or date to give.
  if (!noInvoice) {
    if (!text(body.invoiceNumber)) errors.invoiceNumber = 'Enter the invoice number';
    const invoiceDate = text(body.invoiceDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate) || Number.isNaN(new Date(invoiceDate).getTime())) {
      errors.invoiceDate = 'Enter the invoice date';
    }
  }

  const amount = Number.parseFloat(text(body.amount));
  if (Number.isNaN(amount) || amount <= 0) errors.amount = 'Enter an amount greater than 0';

  const currency = text(body.currency);
  if (!/^[A-Z]{3}$/.test(currency)) errors.currency = 'Enter a 3-letter currency code, e.g. USD';

  if (!text(body.vendorIban) && !text(body.vendorAccountNumber)) {
    errors.vendorIban = 'Enter the IBAN or the account number';
    errors.vendorAccountNumber = 'Enter the IBAN or the account number';
  }

  if (!text(body.description)) errors.description = 'Describe the business need for this payment';

  // §11 item 6: a structured purpose-of-payment code, for the currencies
  // that need one (seeded: UAH, PLN — see purposeCodes.ts).
  if (requiresPurposeCode(currency) && !isValidPurposeCode(currency, text(body.purposeCode))) {
    errors.purposeCode = `Select a purpose-of-payment code for ${currency} payments`;
  }

  return errors;
}
