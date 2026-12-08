import type { GeneratedParam, GeneratedSchema, GeneratedTable } from '../../../scripts/generate-schema';
import type { ConfigFile, ParamDef, ParamKind, Schema, TableDef } from '../types';
import { CHANNEL_OVERRIDE_KIND, DEPRECATED_ROOT_KEYS, PARAM_OVERRIDES } from './overrides';
import commonJson from './generated/common.json';
import clientJson from './generated/client.json';

/** Config format is identical for all game versions; the reference is the mod branch 1.21.11. */
export const SCHEMA_VERSION = '1.21.11';
/** The mod release the config is generated for (gradle.properties: mod_version). Informational only. */
export const MOD_VERSION = '2.9.0';

function defaultKind(section: string, p: GeneratedParam): ParamKind {
  if (p.type === 'boolean') return 'boolean';
  if (p.type === 'int') return 'int';
  if (p.type === 'string[]') return 'string-list';
  if (section === 'minecraftChatStyle')
    return p.key === 'minecraftChatLinkColor' ? 'color-gradient' : 'mc-template';
  if (section === 'discordChatStyle')
    return typeof p.default === 'string' && /^\s*\{/.test(p.default) && p.default.includes('\n') ? 'json-template' : 'str-template';
  return 'text';
}

function buildParam(section: string, p: GeneratedParam, inherited: string[] | undefined, forceKind?: ParamKind): ParamDef {
  const path = section ? `${section}.${p.key}` : p.key;
  const o = PARAM_OVERRIDES[path] ?? {};
  const kind = o.kind ?? forceKind ?? defaultKind(section, p);
  const def: ParamDef = {
    key: p.key,
    path,
    type: p.type,
    default: p.default,
    comment: p.comment,
    kind,
    emptyMeansDefault: p.type === 'string' && p.default !== '' && kind !== 'secret',
  };
  const range = o.range ?? p.range;
  if (range) def.range = range;
  if (o.enum) def.enum = o.enum;
  if (o.enumIgnoreCase) def.enumIgnoreCase = true;
  const placeholders = o.placeholders ?? p.placeholders ?? inherited;
  if (placeholders) def.placeholders = placeholders;
  if (o.hiddenPlaceholders) def.hiddenPlaceholders = o.hiddenPlaceholders;
  if (o.migrations) def.migrations = o.migrations;
  if (o.legacyDefaults) def.legacyDefaults = o.legacyDefaults;
  return def;
}

function buildTable(section: string, t: GeneratedTable, id: string, forceKind?: (p: GeneratedParam) => ParamKind | undefined): TableDef {
  let inherited: string[] | undefined;
  const params = t.params.map((p) => {
    // A param without its own comment shares the "Parameters:" line of the previous one (death styles).
    if (p.comment) inherited = p.placeholders;
    return buildParam(section, p, p.comment ? undefined : inherited, forceKind?.(p));
  });
  return { id, comment: t.comment, params };
}

const eq = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

function build(file: ConfigFile, gen: GeneratedSchema): Schema {
  const find = (...path: string[]) => gen.tables.find((t) => eq(t.path, path));
  const rootTable = find()!;
  const sections: TableDef[] = [];
  for (const t of gen.tables) {
    if (t.path.length === 1 && !t.isArray) sections.push(buildTable(t.path[0], t, t.path[0]));
  }
  let guild: Schema['guild'] = null;
  if (file === 'common') {
    const g = find('guilds')!;
    guild = {
      comment: g.comment,
      params: buildTable('guilds', g, 'guilds').params,
      linking: buildTable('guilds.accountLinking', find('guilds', 'accountLinking')!, 'guilds.accountLinking'),
      modChannelsComment: find('guilds', 'modChannels')?.comment ?? g.maps?.modChannels ?? null,
      roleMappingComment: find('guilds', 'accountLinking', 'roleSyncMapping')?.comment ?? find('guilds', 'accountLinking')?.maps?.roleSyncMapping ?? null,
      slash: buildTable('guilds.slashCommandPermissions', find('guilds', 'slashCommandPermissions')!, 'guilds.slashCommandPermissions'),
      role: buildTable('guilds.slashCommandPermissions.ExampleRole', find('guilds', 'slashCommandPermissions', 'ExampleRole')!, 'guilds.slashCommandPermissions.ExampleRole'),
      overrides: buildTable('guilds.channelOverrides', find('guilds', 'channelOverrides')!, 'guilds.channelOverrides', (p) =>
        p.type === 'string' ? CHANNEL_OVERRIDE_KIND : undefined,
      ),
    };
  }
  return {
    version: SCHEMA_VERSION,
    file,
    root: buildTable('', rootTable, ''),
    sections,
    guild,
    deprecatedRootKeys: file === 'common' ? DEPRECATED_ROOT_KEYS : [],
  };
}

const cache = new Map<ConfigFile, Schema>();

export function getSchema(file: ConfigFile): Schema {
  let s = cache.get(file);
  if (!s) {
    s = build(file, (file === 'common' ? commonJson : clientJson) as unknown as GeneratedSchema);
    cache.set(file, s);
  }
  return s;
}

/** Channel categories in the order the mod writes them. */
export function channelCategories(schema: Schema): ParamDef[] {
  return schema.guild?.overrides.params.filter((p) => p.kind === 'channel-override') ?? [];
}

export function allParams(schema: Schema): ParamDef[] {
  return [...schema.root.params, ...schema.sections.flatMap((s) => s.params)];
}
