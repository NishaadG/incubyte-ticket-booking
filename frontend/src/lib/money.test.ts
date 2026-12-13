import { describe, expect, it } from 'vitest';
import { formatPaise, paiseToRupeesInput, rupeesToPaise } from './money';

describe('rupeesToPaise (A#9)', () => {
  it.each([
    ['2500', 250000],
    ['2500.5', 250050],
    ['2500.50', 250050],
    ['0.01', 1],
    ['0', 0],
    [' 1,50,000.25 ', 15000025],
    ['0.10', 10],
  ])('turns %j rupees into %i paise exactly', (input, paise) => {
    expect(rupeesToPaise(input)).toBe(paise);
  });

  it('is exact where floating point is not (0.1 + 0.2 style inputs)', () => {
    expect(rupeesToPaise('1.15')).toBe(115);
    expect(rupeesToPaise('4.35')).toBe(435);
  });

  it.each(['', 'abc', '-5', '2.555', '1e3', '12.', '.5'])('rejects %j', (input) => {
    expect(rupeesToPaise(input)).toBeUndefined();
  });
});

describe('formatPaise (A#9)', () => {
  it.each([
    [250000, '₹2,500'],
    [250050, '₹2,500.50'],
    [15000025, '₹1,50,000.25'],
    [1, '₹0.01'],
    [0, 'Free'],
  ])('shows %i paise as %s', (paise, text) => {
    expect(formatPaise(paise)).toBe(text);
  });
});

describe('paiseToRupeesInput', () => {
  it.each([
    [250000, '2500'],
    [250050, '2500.50'],
    [5, '0.05'],
  ])('turns %i paise into the form value %j', (paise, text) => {
    expect(paiseToRupeesInput(paise)).toBe(text);
  });
});
