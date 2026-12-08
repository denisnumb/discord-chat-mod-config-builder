/**
 * A tiny model of net.minecraft.network.chat.Component, enough for what the mod builds:
 * literal / translatable contents, a nullable style and siblings. Booleans in the style are tri-state
 * (undefined = inherit), like the nullable Boolean fields of Minecraft's Style.
 */
import { interpolateGradient } from '../core/colors';

export interface McStyle {
  bold?: boolean;
  italic?: boolean;
  underlined?: boolean;
  strikethrough?: boolean;
  obfuscated?: boolean;
  color?: number;
  click?: string; // OpenUrl
  hover?: string; // ShowText (plain)
  insertion?: string;
}

export type McContent = { type: 'literal'; text: string } | { type: 'translatable'; key: string; args: McComponent[] };

export interface McComponent {
  content: McContent;
  style: McStyle;
  siblings: McComponent[];
}

export type Translate = (key: string) => string;

export const literal = (text: string, style: McStyle = {}): McComponent => ({ content: { type: 'literal', text }, style, siblings: [] });
export const empty = (): McComponent => literal('');
export const translatable = (key: string, args: McComponent[]): McComponent => ({
  content: { type: 'translatable', key, args },
  style: {},
  siblings: [],
});

export function append(parent: McComponent, ...children: McComponent[]): McComponent {
  parent.siblings.push(...children);
  return parent;
}

export function copy(c: McComponent): McComponent {
  return { content: c.content, style: { ...c.style }, siblings: c.siblings.map(copy) };
}

const plainCopy = (c: McComponent): McComponent => ({ content: c.content, style: {}, siblings: [] });

/** Style.applyTo(parent): own values win, missing ones come from the parent. */
export function applyTo(own: McStyle, parent: McStyle): McStyle {
  return {
    bold: own.bold ?? parent.bold,
    italic: own.italic ?? parent.italic,
    underlined: own.underlined ?? parent.underlined,
    strikethrough: own.strikethrough ?? parent.strikethrough,
    obfuscated: own.obfuscated ?? parent.obfuscated,
    color: own.color ?? parent.color,
    click: own.click ?? parent.click,
    hover: own.hover ?? parent.hover,
    insertion: own.insertion ?? parent.insertion,
  };
}

const visualOnly = (s: McStyle): McStyle => ({ ...s, hover: undefined, click: undefined, insertion: undefined });
const interactionOnly = (s: McStyle): McStyle => ({ hover: s.hover, click: s.click, insertion: s.insertion });

export const codePoints = (s: string): string[] => Array.from(s);

// --- formatting of translation templates ---------------------------------------------------------------------------

const FORMAT_PATTERN = /%(?:(\d+)\$)?([A-Za-z%])/g;

/** Decomposes a translated template with component arguments into literal pieces / argument components. */
function decompose(template: string, args: McComponent[]): (string | McComponent)[] {
  const out: (string | McComponent)[] = [];
  let last = 0;
  let sequential = 0;
  for (const m of template.matchAll(FORMAT_PATTERN)) {
    const start = m.index ?? 0;
    if (start > last) out.push(template.substring(last, start));
    if (m[2] === '%') out.push('%');
    else {
      const index = m[1] !== undefined ? parseInt(m[1], 10) - 1 : sequential++;
      out.push(index >= 0 && index < args.length ? args[index] : m[0]);
    }
    last = start + m[0].length;
  }
  if (last < template.length) out.push(template.substring(last));
  return out;
}

/** ComponentUtils.resolveTranslatable: replaces translatable contents by their formatted text. */
export function resolveTranslatable(c: McComponent, translate: Translate): McComponent {
  const resolved: McComponent =
    c.content.type === 'translatable'
      ? { content: { type: 'literal', text: '' }, style: {}, siblings: decompose(translate(c.content.key), c.content.args).map((p) =>
          typeof p === 'string' ? literal(p) : resolveTranslatable(p, translate)) }
      : plainCopy(c);
  resolved.style = { ...c.style };
  for (const s of c.siblings) resolved.siblings.push(resolveTranslatable(s, translate));
  return resolved;
}

export interface Run {
  text: string;
  style: McStyle;
}

/** Component.visit / toFlatList: text pieces with their effective (inherited) style. */
export function toRuns(c: McComponent, translate: Translate, parent: McStyle = {}): Run[] {
  const style = applyTo(c.style, parent);
  const out: Run[] = [];
  if (c.content.type === 'literal') {
    if (c.content.text) out.push({ text: c.content.text, style });
  } else {
    for (const part of decompose(translate(c.content.key), c.content.args)) {
      if (typeof part === 'string') {
        if (part) out.push({ text: part, style });
      } else out.push(...toRuns(part, translate, style));
    }
  }
  for (const s of c.siblings) out.push(...toRuns(s, translate, style));
  return out;
}

export const plainText = (c: McComponent, translate: Translate) => toRuns(c, translate).map((r) => r.text).join('');

// --- gradients ---------------------------------------------------------------------------------------------------

/** ComponentUtils.applyGradientToComponent */
export function applyGradientToComponent(component: McComponent, colors: number[] | null, translate: Translate): McComponent {
  if (!colors || colors.length === 0) return copy(component);

  const resolved = resolveTranslatable(component, translate);
  const flat = toRuns(resolved, translate);

  let gradientLength = 0;
  if (colors.length > 1) for (const part of flat) if (part.style.color === undefined) gradientLength += codePoints(part.text).length;

  const solid = colors.length === 1;
  const segments = Math.max(colors.length - 1, 1);
  const result = empty();
  let index = 0;

  for (const part of flat) {
    if (!part.text) continue;
    const hasOwnColor = part.style.color !== undefined;
    const visual = visualOnly(part.style);
    const interaction = interactionOnly(part.style);

    if (hasOwnColor || solid) {
      const color = hasOwnColor ? visual : { ...visual, color: colors[0] };
      append(result, literal(part.text, { ...color, ...interaction }));
      continue;
    }

    const group = empty();
    group.style = { ...interaction };
    for (const ch of codePoints(part.text)) {
      const t = gradientLength <= 1 ? 0 : index / (gradientLength - 1);
      append(group, literal(ch, { ...visual, color: interpolateGradient(colors, segments, t) }));
      index++;
    }
    append(result, group);
  }
  return result;
}

export const buildGradientComponent = (text: string, colors: number[] | null, translate: Translate) =>
  applyGradientToComponent(literal(text), colors, translate);

/** ComponentUtils.mergeStyles: `main` wins, booleans collapse to true-or-unset (JavaUtils.orNull). */
function mergeStyles(main: McStyle, second: McStyle): McStyle {
  const or = (a?: boolean, b?: boolean) => (a || b ? true : undefined);
  return {
    bold: or(main.bold, second.bold),
    italic: or(main.italic, second.italic),
    underlined: or(main.underlined, second.underlined),
    strikethrough: or(main.strikethrough, second.strikethrough),
    obfuscated: or(main.obfuscated, second.obfuscated),
    color: main.color ?? second.color,
    click: main.click ?? second.click,
    hover: main.hover ?? second.hover,
    insertion: main.insertion ?? second.insertion,
  };
}

/** ComponentUtils.applyStyleRecursive */
export function applyStyleRecursive(component: McComponent, underlay: McStyle, isRoot: boolean): McComponent {
  const layer = isRoot ? underlay : visualOnly(underlay);
  const merged = mergeStyles(component.style, layer);
  const result: McComponent = { content: component.content, style: merged, siblings: [] };
  for (const s of component.siblings) result.siblings.push(applyStyleRecursive(copy(s), underlay, false));
  return result;
}
