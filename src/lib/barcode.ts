/** Local GTIN helpers. No catalog lookup, no network, no image leaves the device. */

const GTIN_LENGTHS = new Set([8, 13, 14]);

function hasValidCheckDigit(code: string): boolean {
  let sum = 0;
  let weight = 3;
  for (let index = code.length - 2; index >= 0; index--) {
    sum += Number(code[index]) * weight;
    weight = 4 - weight;
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(code[code.length - 1]);
}

/**
 * Canonicalize UPC-A to the equivalent 13-digit EAN form, strip scanner
 * separators, and reject codes whose check digit does not match. Returning
 * null lets the UI explain a bad manual entry instead of storing it.
 */
export function normalizeBarcode(raw: string): string | null {
  let code = String(raw).trim().replace(/[\s-]/g, '');
  if (!/^\d+$/.test(code)) return null;
  if (code.length === 12) code = `0${code}`;
  if (!GTIN_LENGTHS.has(code.length)) return null;
  return hasValidCheckDigit(code) ? code : null;
}

/** Short human grouping; the stored value is always plain digits. */
export function barcodeLabel(code: string): string {
  if (code.length === 13) return `${code.slice(0, 1)} ${code.slice(1, 7)} ${code.slice(7)}`;
  return code;
}
