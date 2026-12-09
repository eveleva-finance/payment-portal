// A compact icon-only button for row actions in tables. `label` is both the
// tooltip shown on hover / keyboard focus and the accessible name, so the
// action is never icon-only for screen readers. Icons are inline SVGs, like
// the sidebar's — no icon library.

const ICONS = {
  edit: (
    <>
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      <path d="M13.5 6.5l4 4" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3.5 7l8.5 6 8.5-6" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l9-9M16 7l3 3M14 9l2 2" />
    </>
  ),
  cancel: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </>
  ),
  userOff: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" />
      <path d="M17 8l4 4M21 8l-4 4" />
    </>
  ),
  userOn: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" />
      <path d="M16 10l2 2 4-4" />
    </>
  ),
  // Organisation-level on/off (e.g. a payer entity): a "no entry" circle and a check circle.
  deactivate: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
    </>
  ),
  activate: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.7 2.7L16 9.8" />
    </>
  ),
} as const;

export type IconName = keyof typeof ICONS;

export default function IconButton({
  icon,
  label,
  tone,
  disabled,
  onClick,
}: {
  icon: IconName;
  label: string;
  tone?: 'danger' | 'success';
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={tone ? `icon-btn icon-${tone}` : 'icon-btn'}
      aria-label={label}
      data-tooltip={label}
      disabled={disabled}
      onClick={onClick}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {ICONS[icon]}
      </svg>
    </button>
  );
}
