/** The 16 color names understood by ColorUtils.colorNameToInt in the mod (note: "grey", not "gray"). */
export const NAMED_COLORS: Record<string, number> = {
  black: 0x000000,
  darkblue: 0x0000aa,
  darkgreen: 0x00aa00,
  darkaqua: 0x00aaaa,
  darkred: 0xaa0000,
  darkpurple: 0xaa00aa,
  gold: 0xffaa00,
  grey: 0xaaaaaa,
  darkgrey: 0x555555,
  blue: 0x5555ff,
  green: 0x55ff55,
  aqua: 0x55ffff,
  red: 0xff5555,
  lightpurple: 0xff55ff,
  yellow: 0xffff55,
  white: 0xffffff,
};

export const DEFAULT_CHAT_LINK_COLOR = 0x00b7ff;

export type ColorProblem = 'invalid' | 'nameCase' | 'shortHex' | 'oddHexLength';

export interface ColorAnalysis {
  /** Value the mod would obtain, or null when the mod rejects the string. */
  value: number | null;
  /** True when the string is exactly what the builder would write itself. */
  clean: boolean;
  problems: ColorProblem[];
  /** Canonical spelling (lowercase name or #rrggbb) when the value is acceptable. */
  canonical?: string;
}

export function toHex(n: number): string {
  return '#' + n.toString(16).padStart(6, '0');
}

/**
 * Mirrors ColorUtils.parseColor of the mod, including its quirks:
 *  - names are looked up case-insensitively but read case-sensitively -> "Red" is rejected;
 *  - any hex length is accepted, so "#fff" means 0x000fff, NOT white.
 * `canonical` suggests the spelling the user most likely meant.
 */
export function analyzeColor(input: string): ColorAnalysis {
  const lower = input.toLowerCase();
  if (lower in NAMED_COLORS) {
    if (input !== lower) return { value: null, clean: false, problems: ['nameCase'], canonical: lower };
    return { value: NAMED_COLORS[lower], clean: true, problems: [], canonical: lower };
  }
  if (!lower.startsWith('#')) return { value: null, clean: false, problems: ['invalid'] };
  const hex = lower.slice(1);
  if (!/^[0-9a-f]+$/.test(hex) || hex.length > 7) return { value: null, clean: false, problems: ['invalid'] };
  const value = parseInt(hex, 16);
  if (hex.length === 6) return { value, clean: input === lower, problems: [], canonical: toHex(value) };
  if (hex.length === 3) {
    // the mod does NOT expand shorthand: it reads 0x000fff
    return { value, clean: false, problems: ['shortHex'], canonical: '#' + hex.split('').map((c) => c + c).join('') };
  }
  return { value, clean: false, problems: ['oddHexLength'], canonical: toHex(value) };
}

export interface GradientAnalysis {
  /** null = the mod falls back to DEFAULT_CHAT_LINK_COLOR */
  colors: number[] | null;
  /** Fixed-up spelling (trimmed, lowercase) if every part is acceptable after fixing. */
  normalized?: string;
  /** True when the string is accepted by the mod as-is. */
  acceptedAsIs: boolean;
  problems: { index: number; problem: ColorProblem }[];
}

/** ColorUtils.parseGradientColors: split(";"), no trimming. */
export function analyzeGradient(input: string): GradientAnalysis {
  const parts = input.split(';');
  const problems: GradientAnalysis['problems'] = [];
  const colors: number[] = [];
  const fixed: string[] = [];
  let asIs = true;
  let fixable = true;
  parts.forEach((p, index) => {
    const a = analyzeColor(p);
    if (a.value === null) asIs = false;
    else colors.push(a.value);
    for (const problem of a.problems) problems.push({ index, problem });
    const t = analyzeColor(p.trim());
    if (t.problems.includes('invalid') || t.problems.includes('oddHexLength') || t.problems.includes('shortHex') || !t.canonical) fixable = false;
    else fixed.push(t.canonical);
    if (p !== p.trim() && !problems.some((x) => x.index === index)) problems.push({ index, problem: 'invalid' });
  });
  return {
    colors: asIs ? colors : null,
    acceptedAsIs: asIs,
    normalized: fixable ? fixed.join(';') : undefined,
    problems,
  };
}

/** ColorUtils.parseColor as a plain number-or-null function. */
export function parseColor(input: string): number | null {
  return analyzeColor(input).value;
}

/** ColorUtils.parseGradientColors: all parts must parse, otherwise null. */
export function parseGradientColors(input: string): number[] | null {
  const colors: number[] = [];
  for (const part of input.split(';')) {
    const c = parseColor(part);
    if (c === null) return null;
    colors.push(c);
  }
  return colors;
}

/** ColorUtils.interpolateGradient (java.awt.Color based, Math.round on each channel). */
export function interpolateGradient(colors: number[], segments: number, t: number): number {
  if (t <= 0) return colors[0];
  if (t >= 1) return colors[colors.length - 1];
  const scaled = t * segments;
  const index = Math.min(Math.floor(scaled), segments - 1);
  const local = scaled - index;
  const from = colors[index];
  const to = colors[index + 1];
  const lerp = (a: number, b: number) => Math.round(a + (b - a) * local);
  const r = lerp((from >> 16) & 255, (to >> 16) & 255);
  const g = lerp((from >> 8) & 255, (to >> 8) & 255);
  const b = lerp(from & 255, to & 255);
  return (r << 16) | (g << 8) | b;
}
