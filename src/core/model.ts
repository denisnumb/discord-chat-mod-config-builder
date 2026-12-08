import { analyzeGradient } from './colors';
import { channelCategories } from './schema';
import type { ConfigFile, ConfigModel, Guild, ParamDef, Role, Schema, Value } from './types';

let uidCounter = 0;
export const newUid = () => `g${Date.now().toString(36)}${(uidCounter++).toString(36)}`;

export interface CreateOptions {
  /** Number of guild entries for the common file (the mod itself generates 1). */
  guilds?: number;
  /** Add the "ExampleRole" table the mod writes into a fresh config. */
  exampleRole?: boolean;
}

export function createGuild(schema: Schema, opts: { exampleRole?: boolean } = {}): Guild {
  if (!schema.guild) throw new Error('This schema has no guild section');
  return {
    uid: newUid(), linking: {}, modChannels: [], roleSyncMapping: [],
    params: {},
    slash: {
      roles: opts.exampleRole ? [{ name: 'ExampleRole', allow: [], deny: [] }] : [],
    },
    overrides: {},
  };
}

export function createModel(file: ConfigFile, schema: Schema, opts: CreateOptions = {}): ConfigModel {
  const values: ConfigModel['values'] = { '': {} };
  for (const s of schema.sections) values[s.id] = {};
  const count = schema.guild ? opts.guilds ?? 1 : 0;
  return {
    file,
    values,
    guilds: Array.from({ length: count }, () => createGuild(schema, { exampleRole: opts.exampleRole })),
  };
}

export const newRole = (name = ''): Role => ({ name, allow: [], deny: [] });

// ---- effective values ------------------------------------------------------------

const sameList = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);

export function valuesEqual(a: Value | undefined, b: Value | undefined): boolean {
  return Array.isArray(a) || Array.isArray(b) ? sameList(a, b) : a === b;
}

/** What the mod ends up with / what the builder writes for a raw (possibly unset) value. */
export function effectiveValue(def: ParamDef, raw: Value | undefined): Value {
  if (raw === undefined) return def.default;
  if (typeof raw === 'string') {
    let s = raw;
    if (['webMap.webMapLinkTemplate', 'guilds.accountLinking.linkedRole'].includes(def.path)) return s.trim();
    if (['guilds.accountLinking.nicknameTemplate', 'discordChatStyle.discordXaeroWaypointStyle'].includes(def.path) && !s.trim()) return def.default;
    if (def.kind === 'json-template') {
      s = s.replace(/\r/g, ''); // mod normalizer
      return s.trim() === '' ? def.default : s;
    }
    if (def.emptyMeansDefault && s === '') return def.default;
    if (def.kind === 'color-gradient') return analyzeGradient(s).normalized ?? s;
    if (def.enum && def.enumIgnoreCase) {
      const hit = def.enum.find((e) => e.toLowerCase() === s.trim().toLowerCase());
      if (hit) return hit;
    }
    return s;
  }
  if (Array.isArray(raw)) {
    if (def.path === 'api.disabledMods') return normalizeCommandList(raw, true);
    if (def.kind === 'command-list') return normalizeCommandList(raw, def.path.startsWith('logsConfig'));
    return raw;
  }
  return raw;
}

export function normalizeCommandList(list: string[], lowercase: boolean): string[] {
  const out: string[] = [];
  for (const item of list) {
    let s = item.trim();
    if (s === '') continue;
    if (lowercase) s = s.toLowerCase();
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

export { channelCategories };
