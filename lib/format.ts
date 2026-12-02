export function usd(n: number, compact = false): string {
  if (!Number.isFinite(n)) return "$0";
  const abs = Math.abs(n);
  if (compact && abs >= 10_000) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(n);
  }
  // Whole dollars from $10 up, cents below, extra precision under $1.
  const digits = abs >= 10 ? 0 : abs >= 1 ? 2 : 4;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: abs >= 10 ? 0 : 2,
    maximumFractionDigits: digits,
  }).format(n);
}

export function amount(n: number): string {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(2) + "K";
  if (n >= 1) return n.toFixed(2);
  return n.toPrecision(3);
}

export function pct(n: number): string {
  if (!Number.isFinite(n)) return "0%";
  const v = Math.abs(n);
  return (v >= 10 ? v.toFixed(0) : v.toFixed(1)) + "%";
}

/** Loss as a signed percent: "−16%", or "0%" when it rounds to nothing. */
export function loss(n: number): string {
  if (!Number.isFinite(n) || Math.abs(n) < 0.05) return "0%";
  return "−" + pct(n);
}

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
