import { MINECRAFT_LOCALES } from './locales';
import { analyzeColor, analyzeGradient } from './colors';
import { channelCategories } from './schema';
import { parseTemplateJson } from './json';
import { isEveryoneRole } from './permissions';
import { effectiveValue } from './model';
import { findPlaceholders, hasBareTimestamp, unknownPlaceholders } from './placeholders';
import type { ConfigModel, Guild, Issue, ParamDef, Schema, Severity, TableDef, Value } from './types';

type Add = (severity: Severity, code: string, path: string, params?: Issue['params']) => void;

const SNOWFLAKE = /^\d{17,20}$/;
/** Discord limits for message payloads (warnings only: placeholders change the final length). */
const LIMITS = { content: 2000, title: 256, description: 4096, fields: 25, authorName: 256, footerText: 2048 };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateJsonTemplate(def: ParamDef, text: string, path: string, add: Add) {
  const src = text.replace(/\r/g, '');
  if (src.trim() === '') return; // the mod falls back to the default
  let parsed: unknown;
  try {
    parsed = parseTemplateJson(src);
  } catch (e) {
    add('error', 'json.syntax', path, { message: (e as Error).message });
    return;
  }
  if (!isPlainObject(parsed)) {
    add('error', 'json.notObject', path);
    return;
  }
  if (!('content' in parsed) && !('embed' in parsed)) {
    add('error', 'json.missingKeys', path);
    return;
  }
  for (const name of unknownPlaceholders(def, src)) add('warning', 'placeholder.unknown', path, { name });

  const limit = (len: number, max: number, what: string) => {
    if (len > max) add('warning', 'discord.limit', path, { what, max, length: len });
  };
  if (typeof parsed.content === 'string') limit(parsed.content.length, LIMITS.content, 'content');
  const embed = parsed.embed;
  if (embed === undefined) return;
  if (!isPlainObject(embed)) {
    add('warning', 'json.embedNotObject', path);
    return;
  }
  if (typeof embed.title === 'string') limit(embed.title.length, LIMITS.title, 'embed.title');
  if (typeof embed.description === 'string') limit(embed.description.length, LIMITS.description, 'embed.description');
  if (Array.isArray(embed.fields)) limit(embed.fields.length, LIMITS.fields, 'embed.fields');
  if (isPlainObject(embed.author) && typeof embed.author.name === 'string') limit(embed.author.name.length, LIMITS.authorName, 'embed.author.name');
  if (isPlainObject(embed.footer) && typeof embed.footer.text === 'string') limit(embed.footer.text.length, LIMITS.footerText, 'embed.footer.text');
  if (typeof embed.color === 'string' && findPlaceholders(embed.color).length === 0) {
    // the mod silently drops an unparsable color (JsonTemplate: embed.remove("color"))
    const a = analyzeColor(embed.color);
    if (a.value === null) add('warning', 'embed.colorInvalid', path, { value: embed.color, suggestion: a.canonical ?? '' });
    else if (a.problems.includes('shortHex')) add('warning', 'color.shortHex', path, { value: embed.color, suggestion: a.canonical ?? '' });
  }
}

function validateParam(def: ParamDef, raw: Value | undefined, path: string, add: Add) {
  if (raw === undefined) return;

  switch (def.type) {
    case 'int':
      if (typeof raw !== 'number' || !Number.isInteger(raw)) return add('error', 'value.notInteger', path);
      if (def.range && (raw < def.range.min || raw > def.range.max))
        add('error', 'value.range', path, { min: def.range.min, max: def.range.max, value: raw });
      return;
    case 'boolean':
      if (typeof raw !== 'boolean') add('error', 'value.type', path, { expected: 'boolean' });
      return;
    case 'string[]':
      if (!Array.isArray(raw)) return add('error', 'value.type', path, { expected: 'list' });
      if (def.kind === 'command-list') {
        if (raw.some((x) => x.trim() === '')) add('info', 'list.emptyItem', path);
        else if (new Set(raw.map((x) => x.trim())).size !== raw.length) add('info', 'list.duplicate', path);
        // /cmd permissions compare the bare command name case-sensitively ("ban", not "/ban" or "Ban")
        const guildList = def.path.startsWith('guilds.');
        const bad = raw.map((x) => x.trim()).filter((x) => x !== '' && (x.startsWith('/') || /\s/.test(x) || (guildList && x !== x.toLowerCase())));
        if (bad.length) add('warning', 'permissions.badCommand', path, { commands: bad.join(', ') });
      }
      return;
    case 'string':
      break;
  }
  if (typeof raw !== 'string') return add('error', 'value.type', path, { expected: 'string' });
  const s = raw;
  const blankUsesDefault = def.emptyMeansDefault && (def.kind === 'json-template' ? s.trim() === '' : s === '');

  if (def.enum && !blankUsesDefault) {
    const ok = def.enum.some((e) => (def.enumIgnoreCase ? e.toLowerCase() === s.trim().toLowerCase() : e === s));
    if (!ok) return add('error', 'value.enum', path, { values: def.enum.join(', ') });
  }
  if (blankUsesDefault) return;

  switch (def.kind) {
    case 'locale':
      // the UI only offers known locales; an imported unknown one is still worth a note
      if (s !== 'en_us' && !MINECRAFT_LOCALES.includes(s)) add('warning', 'locale.unknown', path, { value: s });
      break;
    case 'url':
      if (s !== '' && !/^https?:\/\//i.test(s)) add('warning', 'url.scheme', path);
      break;
    case 'snowflake':
      if (s !== '' && !SNOWFLAKE.test(s)) add('warning', 'snowflake.format', path);
      break;
    case 'channel-override':
      if (s !== '' && s !== '-1' && !SNOWFLAKE.test(s)) add('warning', 'snowflake.format', path);
      break;
    case 'color-gradient': {
      const a = analyzeGradient(s);
      if (!a.acceptedAsIs && a.normalized) add('info', 'color.normalized', path, { from: s, to: a.normalized });
      else if (!a.acceptedAsIs) add('error', 'color.invalid', path, { value: s });
      else {
        for (const p of a.problems) if (p.problem === 'shortHex') add('warning', 'color.shortHex', path, { value: s.split(';')[p.index] });
      }
      break;
    }
    case 'json-template':
      validateJsonTemplate(def, s, path, add);
      // Discord shows a bare {timestamp} as a number of seconds; it belongs in <t:{timestamp}:STYLE>
      if (hasBareTimestamp(s)) add('warning', 'timestamp.bare', path);
      break;
    case 'mc-template':
    case 'str-template':
      for (const name of unknownPlaceholders(def, s)) add('warning', 'placeholder.unknown', path, { name });
      if (def.path === 'webMap.webMapLinkTemplate' && s.trim() && !/^https?:\/\//i.test(s.trim())) add('warning', 'url.scheme', path);
      if (def.path.startsWith('discordChatStyle.') && def.kind === 'str-template' && hasBareTimestamp(s)) add('warning', 'timestamp.bare', path);
      break;
    default:
      break;
  }
  if (def.path === 'webhookModeConfig.webhookServerName' && s.length > 80) add('warning', 'webhook.nameLength', path, { max: 80 });
}

function validateTable(table: TableDef, values: Record<string, Value | undefined> | undefined, prefix: string, add: Add) {
  for (const p of table.params) validateParam(p, values?.[p.key], prefix ? `${prefix}.${p.key}` : p.key, add);
}

function validateGuild(schema: Schema, g: Guild, index: number, effectiveIds: string[], add: Add) {
  const gs = schema.guild!;
  const path = `guilds[${index}]`;
  validateTable({ id: 'guilds', comment: null, params: gs.params }, g.params, path, add);

  const id = effectiveIds[index];
  if (id === '') add('warning', 'guild.idEmpty', `${path}.guildId`);
  else if (effectiveIds.indexOf(id) !== index) add('error', 'guild.duplicateId', `${path}.guildId`, { id });
  if (String(effectiveValue(gs.params.find((p) => p.key === 'defaultChannelId')!, g.params.defaultChannelId)) === '')
    add('warning', 'guild.defaultChannelEmpty', `${path}.defaultChannelId`);

  validateTable(gs.linking, g.linking, path + '.accountLinking', add);
  for (const kind of ['modChannels', 'roleSyncMapping'] as const) {
    const channel = kind === 'modChannels';
    const keys = new Set<string>();
    const groups = new Set<string>();
    g[kind].forEach((entry, i) => {
      const rowPath = path + (channel ? '.' : '.accountLinking.') + kind + '[' + i + ']';
      const key = entry.key.trim();
      const value = entry.value.trim();
      const lookup = channel ? key : key.toLowerCase();
      if (channel) {
        if (!key || keys.has(lookup)) add('error', 'map.key', rowPath);
        if (key && !/^[a-z][a-z0-9_-]{1,63}:[a-z0-9_-]{1,64}$/.test(key)) add('warning', 'map.slot', rowPath);
        if (entry.value !== '' && value !== '-1' && !SNOWFLAKE.test(value)) add('error', 'snowflake.format', rowPath);
      } else {
        if (!key) add('error', 'role.nameEmpty', rowPath);
        else if (keys.has(lookup)) add('error', 'role.duplicate', rowPath, { name: key });
        if (!value || groups.has(value.toLowerCase())) add('error', 'map.group', rowPath);
      }
      keys.add(lookup);
      groups.add(value.toLowerCase());
    });
  }
  const slashPath = `${path}.slashCommandPermissions`;
  const checkOverlap = (allow: string[], deny: string[], p: string) => {
    const both = allow.map((x) => x.trim()).filter((x) => x && deny.map((d) => d.trim()).includes(x));
    if (both.length) add('info', 'permissions.denyWins', p, { commands: both.join(', ') });
  };
  // "@everyone" and a section named like the guild id are the same thing for the mod: only the first one is used
  let everyoneSeen: string | null = null;

  const seen = new Set<string>();
  g.slash.roles.forEach((role, i) => {
    const rp = `${slashPath}.roles[${i}]`;
    const name = role.name.trim();
    if (name === '') add('error', 'role.nameEmpty', `${rp}.name`);
    else if (isEveryoneRole(name, id) && everyoneSeen !== null) add('warning', 'role.everyoneDuplicate', `${rp}.name`, { name, first: everyoneSeen });
    else if (seen.has(name)) add('error', 'role.duplicate', `${rp}.name`, { name });
    seen.add(name);
    if (isEveryoneRole(name, id) && everyoneSeen === null) everyoneSeen = name;
    validateTable(gs.role, { allow: role.allow, deny: role.deny }, rp, add);
    checkOverlap(role.allow, role.deny, rp);
  });

  validateTable(gs.overrides, g.overrides, `${path}.channelOverrides`, add);
  if (g.overrides.pinnedStatusMessageChannelId === '-1')
    add('warning', 'overrides.pinnedDisabled', `${path}.channelOverrides.pinnedStatusMessageChannelId`);
}

/** Validates a model against the mod's rules (see comments in the schema) and a few builder-only checks. */
export function validateModel(schema: Schema, model: ConfigModel): Issue[] {
  const issues: Issue[] = [];
  const add: Add = (severity, code, path, params) => issues.push({ severity, code, path, params });

  validateTable(schema.root, model.values[''], '', add);
  for (const s of schema.sections) validateTable(s, model.values[s.id], s.id, add);

  if (schema.file === 'common') {
    const token = schema.root.params.find((p) => p.key === 'discordBotToken')!;
    if (String(effectiveValue(token, model.values['']?.discordBotToken)).trim() === '') add('warning', 'token.empty', 'discordBotToken');

    if (model.guilds.length === 0) add('warning', 'guilds.none', 'guilds');
    const idDef = schema.guild!.params.find((p) => p.key === 'guildId')!;
    const ids = model.guilds.map((g) => String(effectiveValue(idDef, g.params.guildId)));
    model.guilds.forEach((g, i) => validateGuild(schema, g, i, ids, add));

    // [!] "When enabling, you must also specify a serverLogsChannelId in the guilds section"
    const logsEnabled = model.values.logsConfig?.serverLogsToDiscordEnabled === true;
    const logsChannelDef = schema.guild!.params.find((p) => p.key === 'serverLogsChannelId')!;
    if (logsEnabled && !model.guilds.some((g) => String(effectiveValue(logsChannelDef, g.params.serverLogsChannelId)) !== ''))
      add('warning', 'logs.noChannel', 'logsConfig.serverLogsToDiscordEnabled');
    // a channel is filled in, but nothing will ever be sent there
    if (!logsEnabled)
      model.guilds.forEach((g, i) => {
        if (String(effectiveValue(logsChannelDef, g.params.serverLogsChannelId)).trim() !== '')
          add('warning', 'logs.channelButDisabled', `guilds[${i}].serverLogsChannelId`);
      });
  }
  if (model.file === 'client' && model.values['']?.emojifulCompatibility === true) {
    for (const key of ['enableEmojiPickerButton', 'enableAttachImageButton']) {
      if (model.values['']?.[key] !== false) add('info', 'client.pickerHidden', key);
    }
  }
  if (model.values.accountLinking?.enabled === true && String(model.values['']?.permissionsProvider).trim().toLowerCase() === 'none' &&
      model.guilds.some(g => g.roleSyncMapping.length)) add('warning', 'map.noProvider', 'permissionsProvider');
  // make sure every category key is known (typos in hand-built models)
  if (schema.guild) {
    const known = new Set(['duplicateMessages', ...channelCategories(schema).map((c) => c.key)]);
    model.guilds.forEach((g, i) => {
      for (const k of Object.keys(g.overrides)) if (!known.has(k)) add('error', 'overrides.unknownKey', `guilds[${i}].channelOverrides.${k}`);
    });
  }
  return issues;
}

export const hasErrors = (issues: Issue[]) => issues.some((i) => i.severity === 'error');
