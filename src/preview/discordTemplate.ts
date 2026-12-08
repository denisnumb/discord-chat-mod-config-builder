/** Port of discord/chat/template/JsonTemplate + StringTemplate. */
import { parseColor } from '../core/colors';
import { parseTemplateJson } from '../core/json';
import type { Translate } from './component';
import { TRANSLATABLES, braces, discordAvailable, translatableOf } from './params';

export interface DiscordEmbed {
  title?: string;
  description?: string;
  url?: string;
  timestamp?: string;
  /** 0xRRGGBB, already parsed (a string "color" is converted exactly like the mod does). */
  color?: number;
  footer?: { text?: string; icon_url?: string };
  author?: { name?: string; url?: string; icon_url?: string };
  thumbnail?: { url?: string };
  image?: { url?: string };
  fields?: { name?: string; value?: string; inline?: boolean }[];
}

export interface DiscordMessageBody {
  content?: string;
  embeds: DiscordEmbed[];
  /** Files attached to the message (shown under it), e.g. a player's screenshot. */
  attachments?: string[];
}

export type DiscordRender = { ok: true; body: DiscordMessageBody } | { ok: false; error: string };

const escapeSpecial = (text: string) => text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const clearTranslated = (text: string) => text.replace(/%s|:|«|»/g, '').trim();

export class JsonTemplate {
  private readonly present: string[];
  private readonly translatableParam: string | null;

  constructor(readonly rawTemplate: string, baseParameters: string[]) {
    this.present = [...discordAvailable(baseParameters)].filter((p) => rawTemplate.includes(braces(p)));
    const t = translatableOf(baseParameters);
    this.translatableParam = t && this.present.includes(t) ? t : null;
  }

  applyParameters(params: Map<string, string>, translate: Translate): DiscordRender {
    let json = this.rawTemplate;
    const tp = this.translatableParam;
    if (tp && !params.has(tp)) json = json.split(braces(tp)).join(clearTranslated(translate(tp)));

    for (const name of this.present) {
      const value = params.get(name);
      if (value !== undefined) json = json.split(braces(name)).join(escapeSpecial(value));
    }

    let parsed: unknown;
    try {
      parsed = parseTemplateJson(json);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: 'JSON object expected' };
    const obj = parsed as Record<string, unknown>;

    const body: DiscordMessageBody = { embeds: [] };
    if ('content' in obj) body.content = typeof obj.content === 'string' ? obj.content : String(obj.content);

    const embed = obj.embed;
    if (embed && typeof embed === 'object') {
      const e = { ...(embed as Record<string, unknown>) };
      if (typeof e.color === 'string') {
        const c = parseColor(e.color);
        if (c === null) delete e.color;
        else e.color = c;
      }
      body.embeds.push(e as DiscordEmbed);
    }
    return { ok: true, body };
  }
}

/** StringTemplate: plain replacement, no escaping, no availability filter. */
export function applyStringTemplate(raw: string, params: Map<string, string>): string {
  let result = raw;
  for (const [name, value] of params) result = result.split(braces(name)).join(value);
  return result;
}

export { TRANSLATABLES };
