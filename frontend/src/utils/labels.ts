/** Strip hardware jargon from meter labels for display (e.g. "Split AC 1.5T CT" → "Split AC 1.5T"). */
export function friendlyAppliance(label: string | null | undefined): string {
  if (!label) return 'Appliance';
  return label.replace(/\s+CT$/i, '').trim();
}
