/** Door frame with a chart line walking out of it: take what you made and leave. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="mark">
      <rect width="32" height="32" rx="7" fill="var(--sign-green)" />
      <path
        d="M14 7H9.5A2.5 2.5 0 0 0 7 9.5v13A2.5 2.5 0 0 0 9.5 25H14"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M11 19.5l4-4 3 3 7-7.5M20.5 11h4.5v4.5"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <button className="logo" onClick={onClick} aria-label="Exit home">
      <Mark />
      <span className="wordmark">Exit</span>
    </button>
  );
}

/** Sign pictogram used on the result panel. */
export function Pictogram({ kind }: { kind: "ok" | "warn" | "bad" | "pending" }) {
  if (kind === "bad")
    return (
      <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden>
        <circle cx="16" cy="16" r="12" fill="none" stroke="#fff" strokeWidth="2.6" />
        <path d="M9 16h14" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
      </svg>
    );
  if (kind === "warn")
    return (
      <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden>
        <path d="M16 5l12 21H4z" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M16 13v6M16 22.5v.5" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden>
      <path d="M14 6H8.5A2.5 2.5 0 0 0 6 8.5v15A2.5 2.5 0 0 0 8.5 26H14" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M12.5 16H27m-5-5 5 5-5 5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
