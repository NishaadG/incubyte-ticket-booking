/**
 * Money on the frontend (A#9). The API speaks whole paise; only the UI converts, and it does
 * so with string arithmetic so no floating-point error can creep in (2.15 × 100 ≠ 215 in floats).
 */

/** Rupees typed by a person ("2,500.50") to whole paise, or undefined if it isn't a valid amount. */
export function rupeesToPaise(input: string): number | undefined {
  const cleaned = input.trim().replaceAll(',', '');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return undefined;
  const [, rupees = '0', fraction = ''] = match;
  return Number(rupees) * 100 + Number(fraction.padEnd(2, '0'));
}

/** Paise as a price for display, with Indian grouping: 15000025 → "₹1,50,000.25", 0 → "Free". */
export function formatPaise(paise: number): string {
  if (paise === 0) return 'Free';
  const wholeRupees = paise % 100 === 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: wholeRupees ? 0 : 2,
    maximumFractionDigits: wholeRupees ? 0 : 2,
  }).format(paise / 100);
}

/** Paise back into a form field value: 250000 → "2500", 250050 → "2500.50". */
export function paiseToRupeesInput(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? String(rupees) : `${rupees}.${String(rest).padStart(2, '0')}`;
}
