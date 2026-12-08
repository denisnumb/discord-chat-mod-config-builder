/**
 * The mod parses templates with Gson in lenient mode. The most important leniency in practice:
 * raw control characters (typically a real line break) inside string literals are accepted -
 * the mod's own default for discordGuildForwardedMessageStyle relies on it.
 *
 * We escape those characters first and then use the strict parser. Other Gson leniencies
 * (comments, single quotes, unquoted keys, trailing commas) are intentionally NOT supported:
 * the builder only ever produces strict JSON.
 */
export function escapeControlCharsInStrings(src: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (!inString) {
      if (c === '"') inString = true;
      out += c;
      continue;
    }
    if (c === '\\') {
      out += c + (src[i + 1] ?? '');
      i++;
    } else if (c === '"') {
      inString = false;
      out += c;
    } else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else if (c === '\t') out += '\\t';
    else if (c < ' ') out += '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0');
    else out += c;
  }
  return out;
}

/** Parses a message template the way the mod does (see above). Throws SyntaxError. */
export function parseTemplateJson(src: string): unknown {
  try {
    return JSON.parse(src);
  } catch (e) {
    const fixed = escapeControlCharsInStrings(src);
    if (fixed === src) throw e;
    return JSON.parse(fixed);
  }
}
