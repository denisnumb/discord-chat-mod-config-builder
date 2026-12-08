/**
 * Port of the mod's markdown package (MarkdownPattern / MarkdownParser / MarkdownToken).
 * Kept deliberately close to the Java code, including the tie-breaking between patterns;
 * differences between this and the mod only affect previews, not the config itself.
 */
import { parseColor, parseGradientColors } from '../core/colors';

/** Java `.` and `\S` semantics (the JS ones differ slightly). */
const D = '[^\\n\\r\\u0085\\u2028\\u2029]';
const S = '[^ \\t\\n\\x0B\\f\\r]';
/** Java `$` (no MULTILINE): end of input or before a final line terminator. */
const END = '(?:\\r\\n|[\\n\\r\\u0085\\u2028\\u2029])?$';

const NB = '(?<!\\\\)'; // not preceded by a backslash
const COLOR = '(?:[a-zA-Z]+|#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6})';
const GRADIENT = `(${COLOR}(?:;${COLOR}){1,9})`;

const re = (source: string) => new RegExp(source, 'u');

export type MarkdownStyle =
  | 'ESCAPED' | 'LINK' | 'UNDERLINED_ITALIC' | 'UNDERLINED' | 'ITALIC_underline' | 'BOLD_ITALIC' | 'BOLD'
  | 'ITALIC_star' | 'STRIKETHROUGH' | 'OBFUSCATED' | 'URL' | 'DISCORD_MENTION' | 'EMOJI'
  | 'GRADIENT_RANGE' | 'GRADIENT_SINGLE' | 'GRADIENT_OPEN' | 'COLOR_RANGE' | 'COLOR_SINGLE' | 'COLOR_OPEN';

/** Order matters (it is the iteration order of MarkdownPattern.withStyle). */
export const PATTERNS: [MarkdownStyle, RegExp][] = [
  ['ESCAPED', re('\\\\([*_~|@><])')],
  ['LINK', re(`${NB}\\[(${D}+?)\\]\\((https?://${S}+)\\)`)],
  ['UNDERLINED_ITALIC', re(`►${NB}_(${D}+?)${NB}_►`)],
  ['UNDERLINED', re(`${NB}►(${D}+?)${NB}►`)],
  ['ITALIC_underline', re(`${NB}_(${D}+?)${NB}_`)],
  ['BOLD_ITALIC', re(`▬${NB}\\*(${D}+?)${NB}\\*▬`)],
  ['BOLD', re(`${NB}▬(${D}+?)${NB}▬`)],
  ['ITALIC_star', re(`${NB}\\*(${D}+?)${NB}\\*`)],
  ['STRIKETHROUGH', re(`${NB}~${NB}~(${D}+?)${NB}~${NB}~`)],
  ['OBFUSCATED', re(`${NB}\\|${NB}\\|(${D}+?)${NB}\\|${NB}\\|`)],
  ['URL', re(`(https?://${S}+)`)],
  ['DISCORD_MENTION', re(`${NB}<(${NB}([@#][!&]?\\d+)|(:${D}+?:\\d+))${NB}>`)],
  ['EMOJI', re(':[a-zA-Z0-9_]{2,}(~([1-9][0-9]*))?:')],
  ['GRADIENT_RANGE', re(`${NB}<${GRADIENT}${NB}>(${D}+?)${NB}</${NB}>`)],
  ['GRADIENT_SINGLE', re(`${NB}<${GRADIENT}${NB}/${NB}>(${S}+)`)],
  ['GRADIENT_OPEN', re(`${NB}<${GRADIENT}${NB}>(${D}*?)(?=(?:<|${END}))`)],
  ['COLOR_RANGE', re(`${NB}<(${COLOR})${NB}>(${D}+?)${NB}<\\1${NB}/${NB}>`)],
  ['COLOR_SINGLE', re(`${NB}<(${COLOR})${NB}/${NB}>(${S}+)`)],
  ['COLOR_OPEN', re(`${NB}<(${COLOR})${NB}>(${D}*?)(?=(?:<|${END}))`)],
];

function exceptAnother(style: MarkdownStyle, another: MarkdownStyle): boolean {
  switch (style) {
    case 'GRADIENT_RANGE':
      return ['GRADIENT_SINGLE', 'GRADIENT_OPEN', 'COLOR_RANGE', 'COLOR_OPEN', 'COLOR_SINGLE'].includes(another);
    case 'COLOR_RANGE':
      return another === 'COLOR_OPEN' || another === 'COLOR_SINGLE';
    case 'UNDERLINED_ITALIC':
      return another === 'UNDERLINED' || another === 'ITALIC_underline';
    case 'BOLD_ITALIC':
      return another === 'BOLD' || another === 'ITALIC_star';
    default:
      return false;
  }
}

export interface MarkdownToken {
  rawText: string;
  text: string;
  url: string | null;
  bold: boolean;
  italic: boolean;
  underlined: boolean;
  strikethrough: boolean;
  obfuscated: boolean;
  isMention: boolean;
  color: number | null;
  gradientColors: number[] | null;
}

export function newToken(rawText: string, text = rawText): MarkdownToken {
  return {
    rawText, text, url: null, bold: false, italic: false, underlined: false, strikethrough: false,
    obfuscated: false, isMention: false, color: null, gradientColors: null,
  };
}

export const isUrl = (t: MarkdownToken) => t.url !== null && t.url !== '';
export const isColored = (t: MarkdownToken) => t.color !== null;
export const isGradient = (t: MarkdownToken) => t.gradientColors !== null && t.gradientColors.length > 0;

export function copyWithText(t: MarkdownToken, text: string, rawText = text): MarkdownToken {
  return { ...t, rawText, text };
}

function combineStyles(t: MarkdownToken, another: MarkdownToken): void {
  t.url = isUrl(t) ? t.url : another.url;
  t.bold ||= another.bold;
  t.italic ||= another.italic;
  t.underlined ||= another.underlined;
  t.strikethrough ||= another.strikethrough;
  t.obfuscated ||= another.obfuscated;
  if (!isColored(t) && !isGradient(t)) {
    t.color = another.color;
    t.gradientColors = another.gradientColors;
  }
}

const blank = (s: string) => /^[\s\u0085]*$/.test(s);

// --- escaping helpers (replaceDoubleSpecialCharacters & co) -------------------------------------------------------

const rx = (source: string) => new RegExp(source, 'gu');
const DOUBLE_REPLACEMENTS: [RegExp, string][] = [
  [rx(`__(${D}+?)_(${D}+?)___`), '►$1_$2_►'],
  [rx(`___(${D}+?)_(${D}+?)__`), '►_$1_$2►'],
  [rx(`\\*\\*(${D}+?)\\*(${D}+?)\\*\\*\\*`), '▬$1*$2*▬'],
  [rx(`\\*\\*\\*(${D}+?)\\*(${D}+?)\\*\\*`), '▬*$1*$2▬'],
  [rx(`${NB}_{3}(${D}+?)${NB}_{3}`), '►_$1_►'],
  [rx(`${NB}\\*{3}(${D}+?)${NB}\\*{3}`), '▬*$1*▬'],
  [rx(`${NB}\\*{2}(${D}+?)${NB}\\*{2}`), '▬$1▬'],
  [rx(`${NB}_{2}(${D}+?)${NB}_{2}`), '►$1►'],
];

export function replaceDoubleSpecialCharacters(text: string): string {
  return DOUBLE_REPLACEMENTS.reduce((acc, [pattern, to]) => acc.replace(pattern, to), text);
}
const replaceDoubleBack = (text: string) => text.split('▬').join('**').split('►').join('__');
const unescape = (text: string) => text.replace(/\\([*_~|@><])/g, '$1');

function addToken(tokens: MarkdownToken[], token: MarkdownToken): void {
  token.text = replaceDoubleBack(unescape(token.text));
  token.rawText = replaceDoubleBack(unescape(token.rawText));
  tokens.push(token);
}

function addTextPart(tokens: MarkdownToken[], part: string): void {
  if (part) addToken(tokens, newToken(part));
}

function setTokenStyles(token: MarkdownToken, style: MarkdownStyle): void {
  switch (style) {
    case 'UNDERLINED_ITALIC': token.underlined = true; token.italic = true; break;
    case 'BOLD_ITALIC': token.bold = true; token.italic = true; break;
    case 'ITALIC_underline': case 'ITALIC_star': token.italic = true; break;
    case 'UNDERLINED': token.underlined = true; break;
    case 'BOLD': token.bold = true; break;
    case 'STRIKETHROUGH': token.strikethrough = true; break;
    case 'OBFUSCATED': token.obfuscated = true; break;
  }
}

export function parseMarkdown(input: string, urlMapping: Record<string, string> = {}): MarkdownToken[] {
  const rawText = replaceDoubleSpecialCharacters(input);
  const tokens: MarkdownToken[] = [];
  let currentPos = 0;

  while (currentPos < rawText.length) {
    const rest = rawText.substring(currentPos);
    let match: RegExpExecArray | null = null;
    let style: MarkdownStyle | null = null;

    for (const [candidateStyle, pattern] of PATTERNS) {
      const current = pattern.exec(rest);
      if (!current) continue;
      if (match && style) {
        if ((exceptAnother(style, candidateStyle) && match.index === current.index) || match.index < current.index) continue;
      }
      match = current;
      style = candidateStyle;
    }

    if (!match || !style) {
      addTextPart(tokens, rest);
      break;
    }

    addTextPart(tokens, rest.substring(0, match.index));

    const matched = match[0];
    const inner = match[1] ?? null;
    let token: MarkdownToken;

    switch (style) {
      case 'URL':
        token = newToken(matched);
        token.url = urlMapping[matched] ?? matched;
        break;
      case 'LINK': {
        token = newToken(matched, inner ?? '');
        token.url = urlMapping[match[2]] ?? match[2];
        break;
      }
      case 'DISCORD_MENTION':
        token = newToken(matched);
        token.isMention = true;
        break;
      case 'EMOJI':
        token = newToken(matched);
        break;
      case 'GRADIENT_RANGE': case 'GRADIENT_SINGLE': case 'GRADIENT_OPEN': {
        const colors = parseGradientColors(match[1]);
        const colored = match[2];
        if (colors && !blank(colored)) {
          token = newToken(matched, colored);
          token.gradientColors = colors;
        } else token = newToken(matched);
        break;
      }
      case 'COLOR_RANGE': case 'COLOR_SINGLE': case 'COLOR_OPEN': {
        const color = parseColor(match[1]);
        const colored = match[2];
        if (color !== null && !blank(colored)) {
          token = newToken(matched, colored);
          token.color = color;
        } else token = newToken(matched);
        break;
      }
      default:
        token = newToken(matched, inner ?? '');
        setTokenStyles(token, style);
    }

    if (token.rawText !== token.text) {
      for (const innerToken of parseMarkdown(token.text, urlMapping)) {
        combineStyles(innerToken, token);
        addToken(tokens, innerToken);
      }
    } else {
      addToken(tokens, token);
    }

    currentPos += match.index + matched.length;
  }
  return tokens;
}
