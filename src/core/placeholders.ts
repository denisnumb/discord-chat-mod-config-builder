import type { ParamDef } from './types';

const PLACEHOLDER_RE = /\{([A-Za-z_][A-Za-z0-9_.]*)\}/g;

export interface PlaceholderUse {
  name: string;
  index: number;
}

/** All {placeholder} occurrences in a template text. */
export function findPlaceholders(text: string): PlaceholderUse[] {
  return [...text.matchAll(PLACEHOLDER_RE)].map((m) => ({ name: m[1], index: m.index ?? 0 }));
}

/**
 * Placeholders that are substituted for a given parameter:
 *  - the ones listed in its "Parameters:" comment;
 *  - Minecraft styles: {HH} {MM} {SS} always, {x} {y} {z} {dimension} when {player} is available;
 *  - Discord JSON styles: {timestamp} {datetime} always, {x} {y} {z} {dimension} {player_avatar_url} with {player}.
 * Plain string sub-styles (str-template) only get their own list.
 */
export function availablePlaceholders(def: ParamDef): string[] {
  const own = def.placeholders ?? [];
  const set = new Set(own);
  const hasPlayer = set.has('player');
  if (def.kind === 'mc-template') {
    ['HH', 'MM', 'SS'].forEach((p) => set.add(p));
    if (hasPlayer) ['x', 'y', 'z', 'dimension', 'prefix', 'suffix'].forEach((p) => set.add(p));
  } else if (def.kind === 'json-template') {
    ['timestamp', 'datetime'].forEach((p) => set.add(p));
    if (hasPlayer) ['x', 'y', 'z', 'dimension', 'prefix', 'suffix', 'player_avatar_url'].forEach((p) => set.add(p));
  }
  return [...set];
}

/** Placeholders used in `text` that are not available for `def` (deduplicated, in order of appearance). */
export function unknownPlaceholders(def: ParamDef, text: string): string[] {
  const known = new Set(availablePlaceholders(def));
  const out: string[] = [];
  for (const { name } of findPlaceholders(text)) {
    if (!known.has(name) && !out.includes(name)) out.push(name);
  }
  return out;
}

// ---- {timestamp} and Discord timestamps --------------------------------------------------------------------------

/** Discord timestamp styles (`<t:unix:STYLE>`), in the order the builder offers them; R first (the mod's defaults use it). */
export const TIMESTAMP_STYLES = ['R', 't', 'T', 'd', 'D', 'f', 'F'] as const;
export type TimestampStyle = (typeof TIMESTAMP_STYLES)[number];

const TIMESTAMP = '{timestamp}';
const URL_RE = /https?:\/\/[^\s"'<>]*/g;

/**
 * Positions of `{timestamp}` that Discord would show as a bare number of seconds: not wrapped in `<t:…>` and not part
 * of a URL (a number in a link, e.g. `?t={timestamp}` for cache busting, is legitimate).
 */
export function bareTimestampPositions(text: string): number[] {
  const urls = [...text.matchAll(URL_RE)].map((m) => [m.index ?? 0, (m.index ?? 0) + m[0].length] as const);
  const out: number[] = [];
  for (let i = text.indexOf(TIMESTAMP); i !== -1; i = text.indexOf(TIMESTAMP, i + 1)) {
    if (text.slice(Math.max(0, i - 3), i) === '<t:') continue;
    if (urls.some(([s, e]) => i >= s && i < e)) continue;
    out.push(i);
  }
  return out;
}

export const hasBareTimestamp = (text: string) => bareTimestampPositions(text).length > 0;

export const timestampTag = (style: TimestampStyle) => `<t:${TIMESTAMP}:${style}>`;

/** Wraps every bare `{timestamp}` into `<t:{timestamp}:STYLE>`. */
export function wrapBareTimestamps(text: string, style: TimestampStyle): string {
  let out = text;
  for (const i of bareTimestampPositions(text).reverse()) out = out.slice(0, i) + timestampTag(style) + out.slice(i + TIMESTAMP.length);
  return out;
}
