import { PAYMENT_MEANS } from '@/lib/paymentMeans';

// A dropdown-autocomplete for the ISO currency code fields (native <datalist>
// rather than a plain free-text input or a new combobox dependency) — the
// suggestion list is this demo's one payment-means master, so it also shows
// which currencies this portal actually knows how to pay out.
export default function CurrencyInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const listId = `${id}-options`;
  return (
    <>
      <input
        id={id}
        type="text"
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        placeholder="USD"
        autoComplete="off"
        maxLength={3}
      />
      <datalist id={listId}>
        {PAYMENT_MEANS.map((r) => (
          <option key={r.currency} value={r.currency}>
            {r.label}
          </option>
        ))}
      </datalist>
    </>
  );
}
