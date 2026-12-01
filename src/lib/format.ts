/** Number formatting helpers. Intl instances are cached: constructing them is expensive. */

const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function kcal(value: number): string {
  return decimal.format(Math.round(value));
}

export function grams(value: number): string {
  return decimal.format(Math.round(value));
}

export function kg(value: number): string {
  return oneDecimal.format(value);
}

export const KG_PER_LB = 0.45359237;
export const GRAMS_PER_OZ = 28.349523125;

/** Portion text in the user's chosen unit system. */
export function formatPortion(gramsValue: number, units: 'metric' | 'imperial'): string {
  return units === 'imperial'
    ? `${(gramsValue / GRAMS_PER_OZ).toFixed(1)} oz`
    : `${Math.round(gramsValue)} g`;
}

export function kgToLb(value: number): number {
  return value / KG_PER_LB;
}

export function lbToKg(value: number): number {
  return value * KG_PER_LB;
}

/** Stable-enough unique id without a dependency. */
export function uid(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function pct(value: number, total: number): number {
  if (total <= 0) return 0;
  return clamp((value / total) * 100, 0, 100);
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}
