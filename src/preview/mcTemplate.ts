/**
 * Port of MarkdownToComponentConverter + MessageTemplate: turns a minecraft*Style template into a component.
 */
import {
  applyGradientToComponent, applyStyleRecursive, append, buildGradientComponent, copy, empty, literal, translatable,
  type McComponent, type McStyle, type Translate,
} from './component';
import {
  copyWithText, isColored, isGradient, isUrl, parseMarkdown, type MarkdownToken,
} from './markdown';
import {
  ALL_PLACEHOLDER_NAMES, TRANSLATABLES, braces, isTranslatable, markdownSafe, minecraftAvailable, placeholderFromString,
  translatableOf,
} from './params';

export interface McContext {
  translate: Translate;
  /** minecraftChatLinkColor, already parsed (falls back to the default link color in the caller). */
  linkColors: number[];
}

const isBlank = (s: string) => /^[\s\u0085]*$/.test(s);

function validUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/** MarkdownToComponentConverter.applyTokenStyle */
function applyTokenStyle(style: McStyle, token: MarkdownToken, hoverText: string): McStyle {
  const s: McStyle = {
    ...style,
    bold: token.bold,
    italic: token.italic,
    strikethrough: token.strikethrough,
    underlined: token.underlined,
    obfuscated: token.obfuscated,
  };
  if (!isUrl(token) && !isGradient(token) && isColored(token)) s.color = token.color as number;
  if (token.obfuscated) s.hover = hoverText;
  if (isUrl(token)) {
    s.hover = token.obfuscated ? `${hoverText} (${token.url})` : (token.url as string);
    if (validUrl(token.url as string)) s.click = token.url as string;
  }
  return s;
}

export const buildStyleFromToken = (token: MarkdownToken): McStyle => applyTokenStyle({}, token, token.text);

export function convertToken(token: MarkdownToken, ctx: McContext): McComponent {
  const text = token.text;
  let component: McComponent;
  if (isUrl(token)) component = buildGradientComponent(text, ctx.linkColors, ctx.translate);
  else if (isGradient(token)) component = buildGradientComponent(text, token.gradientColors, ctx.translate);
  else component = literal(text);

  if (!isBlank(text)) component.style = applyTokenStyle(component.style, token, text);
  return component;
}

export function convertTokens(tokens: MarkdownToken[], ctx: McContext): McComponent {
  const result = empty();
  for (const t of tokens) append(result, convertToken(t, ctx));
  return result;
}

/** ComponentUtils.applyTokenStyleToComponent */
export function applyTokenStyleToComponent(token: MarkdownToken, value: McComponent, ctx: McContext): McComponent {
  const base = isGradient(token) ? applyGradientToComponent(value, token.gradientColors, ctx.translate) : copy(value);
  return applyStyleRecursive(base, buildStyleFromToken(token), true);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildOrPattern(names: Iterable<string>): RegExp {
  const parts = [...names].map((n) => escapeRe(markdownSafe(n)));
  return parts.length === 0 ? /(?!)/g : new RegExp(parts.join('|'), 'g');
}

/** Params keyed by placeholder name (without braces). */
export type McParams = Map<string, McComponent>;

export class MessageTemplate {
  readonly tokens: MarkdownToken[];
  private readonly availablePattern: RegExp;
  private readonly translatableParam: string | null;

  constructor(readonly rawTemplate: string, baseParameters: string[]) {
    let safe = rawTemplate;
    for (const name of ALL_PLACEHOLDER_NAMES) {
      if (braces(name) !== markdownSafe(name)) safe = safe.split(braces(name)).join(markdownSafe(name));
    }
    this.tokens = parseMarkdown(safe);

    const present = new Set(ALL_PLACEHOLDER_NAMES.filter((n) => safe.includes(markdownSafe(n))));
    const available = minecraftAvailable(baseParameters);
    this.availablePattern = buildOrPattern([...present].filter((n) => available.has(n)));
    const translatableBase = translatableOf(baseParameters);
    this.translatableParam = translatableBase && present.has(translatableBase) ? translatableBase : null;
  }

  applyParameters(params: McParams, ctx: McContext): McComponent {
    return this.translatableParam
      ? this.renderTranslatable(this.translatableParam, params, ctx)
      : renderPlain(this.tokens, this.availablePattern, params, ctx);
  }

  private renderTranslatable(name: string, params: McParams, ctx: McContext): McComponent {
    const args = TRANSLATABLES[name].args;
    const styles = this.parseParameterStyles(args);

    const translatableArgs = args.map((arg) => {
      const style = styles.get(arg);
      const value = params.get(arg) ?? literal('');
      return style ? applyTokenStyleToComponent(style, value, ctx) : copy(value);
    });

    const content = translatable(name, translatableArgs);
    const cleaned = this.removeParametersFromTemplate(args);

    const remaining: McParams = new Map(params);
    args.forEach((a) => remaining.delete(a));
    remaining.set(name, content);

    return renderPlain(cleaned, buildOrPattern(remaining.keys()), remaining, ctx);
  }

  parseParameterStyles(parameters: string[]): Map<string, MarkdownToken> {
    const result = new Map<string, MarkdownToken>();
    const pattern = buildOrPattern(parameters);
    for (const token of this.tokens) {
      for (const m of token.text.matchAll(pattern)) result.set(placeholderFromString(m[0]), token);
    }
    return result;
  }

  private removeParametersFromTemplate(parameters: string[]): MarkdownToken[] {
    const pattern = buildOrPattern(parameters);
    const result: MarkdownToken[] = [];
    let pendingSpaceTrim = false;
    for (const token of this.tokens) {
      const hadPlaceholder = new RegExp(pattern.source).test(token.text);
      let cleaned = token.text.replace(pattern, '');
      if (hadPlaceholder) {
        cleaned = cleaned.trimStart();
        pendingSpaceTrim = true;
      } else if (pendingSpaceTrim) {
        cleaned = cleaned.trimStart();
        pendingSpaceTrim = false;
      }
      if (cleaned) result.push(copyWithText(token, cleaned));
    }
    return result;
  }
}

function renderPlain(tokens: MarkdownToken[], pattern: RegExp, params: McParams, ctx: McContext): McComponent {
  const result = empty();
  for (const token of tokens) {
    const text = token.text;
    const matches = [...text.matchAll(pattern)];
    if (matches.length === 0) {
      append(result, convertToken(token, ctx));
      continue;
    }
    let current = 0;
    for (const m of matches) {
      const start = m.index ?? 0;
      const before = text.substring(current, start);
      if (before) append(result, convertToken(copyWithText(token, before), ctx));
      const value = params.get(placeholderFromString(m[0]));
      if (value) append(result, applyTokenStyleToComponent(token, value, ctx));
      current = start + m[0].length;
    }
    if (current < text.length) append(result, convertToken(copyWithText(token, text.substring(current)), ctx));
  }
  return result;
}

export { isTranslatable };
