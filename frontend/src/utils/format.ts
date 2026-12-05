/**
 * Indian digit grouping (1,01,846) — the app's standard number format.
 * `toLocaleString()` without an explicit locale follows the browser OS
 * locale, which mixed western and Indian grouping across the app.
 */
const inrFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export function formatIN(value: number, decimals = 0): string {
  if (decimals > 0) {
    return value.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  return inrFormatter.format(Math.round(value));
}
