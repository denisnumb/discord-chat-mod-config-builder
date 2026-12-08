import { parse, TomlError } from 'smol-toml';
import { channelCategories } from './schema';
import { createGuild, createModel } from './model';
import { EVERYONE_KEY, isEveryoneRole } from './permissions';
import type { ConfigFile, ConfigModel, Guild, Issue, Migration, ParamDef, Schema, TableDef, Value } from './types';

export interface ImportResult {
  /** null when the file is not valid TOML. */
  model: ConfigModel | null;
  issues: Issue[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);

function coerce(def: ParamDef, v: unknown): { ok: true; value: Value } | { ok: false; actual: string } {
  const actual = Array.isArray(v) ? 'array' : v instanceof Date ? 'date' : typeof v;
  switch (def.type) {
    case 'boolean':
      return typeof v === 'boolean' ? { ok: true, value: v } : { ok: false, actual };
    case 'int': {
      const n = typeof v === 'bigint' ? Number(v) : v;
      return typeof n === 'number' && Number.isSafeInteger(n) ? { ok: true, value: n } : { ok: false, actual };
    }
    case 'string':
      return typeof v === 'string' ? { ok: true, value: v } : { ok: false, actual };
    case 'string[]':
      return Array.isArray(v) && v.every((x) => typeof x === 'string') ? { ok: true, value: v as string[] } : { ok: false, actual };
  }
}

function applyTransform(m: Migration, v: unknown): unknown {
  if (m.transform === 'screenshotUrlToImageUrl' && typeof v === 'string') return v.replaceAll('{screenshot_url}', '{image_url}');
  return v;
}

/** Detects which file a TOML text belongs to (null if undecidable or invalid). */
export function detectFileKind(text: string, schemas: { common: Schema; client: Schema }): ConfigFile | null {
  let raw: Obj;
  try {
    raw = parse(text, { integersAsBigInt: 'asNeeded' }) as Obj;
  } catch {
    return null;
  }
  const keys = Object.keys(raw);
  const hasAny = (s: Schema) => {
    const known = new Set([...s.root.params.map((p) => p.key), ...s.sections.map((x) => x.id), ...(s.guild ? ['guilds'] : [])]);
    return keys.some((k) => known.has(k));
  };
  if (hasAny(schemas.common)) return 'common';
  if (hasAny(schemas.client)) return 'client';
  return null;
}

class Importer {
  issues: Issue[] = [];
  constructor(private schema: Schema) {}

  add(severity: Issue['severity'], code: string, path: string, params?: Issue['params']) {
    this.issues.push({ severity, code, path, params });
  }

  /** Imports one table of simple parameters, applying per-parameter migrations. */
  table(def: TableDef, own: Obj, parent: Obj | undefined, pathPrefix: string, out: Record<string, Value | undefined>, ignoreKeys: string[] = []) {
    const sources = new Set<string>();
    for (const p of def.params) {
      const path = pathPrefix ? `${pathPrefix}.${p.key}` : p.key;
      if (!(p.key in own)) {
        for (const m of p.migrations ?? []) {
          const src = m.fromParent ? parent : own;
          if (src && m.from in src) {
            own[p.key] = applyTransform(m, src[m.from]);
            delete src[m.from];
            this.add('info', 'toml.migrated', path, { from: m.fromParent ? m.from : `${pathPrefix}.${m.from}`, to: path });
            break;
          }
        }
      }
      for (const m of p.migrations ?? []) if (!m.fromParent) sources.add(m.from);
      if (!(p.key in own)) continue;
      const c = coerce(p, own[p.key]);
      if (!c.ok) {
        this.add('error', 'toml.typeMismatch', path, { expected: p.type, actual: c.actual });
        continue;
      }
      if (p.legacyDefaults?.some((l) => valueEq(l, c.value))) {
        this.add('info', 'toml.legacyDefault', path);
        continue; // unset -> current default
      }
      out[p.key] = c.value;
    }
    const known = new Set([...def.params.map((p) => p.key), ...ignoreKeys]);
    for (const key of Object.keys(own)) {
      if (known.has(key)) continue;
      const path = pathPrefix ? `${pathPrefix}.${key}` : key;
      this.add(sources.has(key) ? 'info' : 'warning', sources.has(key) ? 'toml.deprecatedKey' : 'toml.unknownKey', path);
    }
  }

  guild(raw: Obj, index: number): Guild {
    const gs = this.schema.guild!;
    const g = createGuild(this.schema);
    const path = `guilds[${index}]`;
    this.migrateGuild(raw, path);

    this.table({ id: 'guilds', comment: null, params: gs.params }, raw, undefined, path, g.params, ['slashCommandPermissions', 'channelOverrides', 'modChannels', 'accountLinking']);

    g.modChannels = this.entries(raw.modChannels, path + '.modChannels', true);
    const linking = raw.accountLinking;
    if (isObj(linking)) {
      this.table(gs.linking, linking, undefined, path + '.accountLinking', g.linking, ['roleSyncMapping']);
      g.roleSyncMapping = this.entries(linking.roleSyncMapping, path + '.accountLinking.roleSyncMapping', false);
    } else if (linking !== undefined) {
      this.add('error', 'toml.typeMismatch', path + '.accountLinking', { expected: 'table', actual: typeof linking });
    }
    // slash command permissions
    const perms = raw.slashCommandPermissions;
    if (perms !== undefined && !isObj(perms)) {
      this.add('error', 'toml.typeMismatch', `${path}.slashCommandPermissions`, { expected: 'table', actual: typeof perms });
    } else if (isObj(perms)) {
      const own: Obj = {};
      const roles: [string, Obj][] = [];
      for (const [k, v] of Object.entries(perms)) {
        if (isObj(v)) roles.push([k, v]);
        else own[k] = v;
      }
      this.migrateSlashPermissions(own, roles, String(raw.guildId ?? ''), `${path}.slashCommandPermissions`);
      // anything else outside a role section is ignored by the mod
      for (const k of Object.keys(own)) this.add('warning', 'permissions.notInRole', `${path}.slashCommandPermissions.${k}`, { key: k });
      for (const [name, r] of roles) {
        const rv: Record<string, Value | undefined> = {};
        this.table(gs.role, { ...r }, undefined, `${path}.slashCommandPermissions.${name}`, rv);
        g.slash.roles.push({ name, allow: (rv.allow as string[] | undefined) ?? [], deny: (rv.deny as string[] | undefined) ?? [] });
      }
    }

    // channel overrides (category keys are matched case-insensitively, like the mod does)
    const ov = raw.channelOverrides;
    if (ov !== undefined && !isObj(ov)) {
      this.add('error', 'toml.typeMismatch', `${path}.channelOverrides`, { expected: 'table', actual: typeof ov });
    } else if (isObj(ov)) {
      const cats = channelCategories(this.schema);
      const normalized: Obj = {};
      for (const [k, v] of Object.entries(ov)) {
        const cat = cats.find((c) => c.key.toLowerCase() === k.toLowerCase());
        normalized[cat && k !== 'duplicateMessages' ? cat.key : k] = v;
      }
      this.table(gs.overrides, normalized, undefined, `${path}.channelOverrides`, g.overrides);
    }
    return g;
  }

  private entries(raw: unknown, path: string, channel: boolean): Guild['modChannels'] {
    if (raw === undefined) return [];
    if (!isObj(raw)) {
      this.add('error', 'toml.typeMismatch', path, { expected: 'table', actual: typeof raw });
      return [];
    }
    return Object.entries(raw).flatMap(([key, value]) => {
      if (typeof value === 'string' || (channel && (typeof value === 'bigint' || Number.isSafeInteger(value)))) {
        return [{ key, value: String(value).trim() }];
      }
      this.add('error', 'toml.typeMismatch', path + '.' + key, { expected: 'string', actual: typeof value });
      return [];
    });
  }

  /**
   * DiscordGuildsConfig.migrateSlashCommandPermissionsToRolesOnly (configs of mod <= 2.8.0):
   * top-level mode/allow/deny are removed; allow/deny become an "@everyone" section (unless one exists),
   * "top-role" adds "*" to deny of every other role that has no "*" yet.
   */
  private migrateSlashPermissions(own: Obj, roles: [string, Obj][], guildId: string, path: string) {
    const legacy = ['mode', 'allow', 'deny'].filter((k) => k in own);
    if (legacy.length === 0) return;
    const topRole = typeof own.mode === 'string' && own.mode.trim().toLowerCase() === 'top-role';
    const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
    const allow = list(own.allow);
    const deny = list(own.deny);
    for (const k of legacy) delete own[k];

    const hasEveryone = roles.some(([k]) => isEveryoneRole(k, guildId));
    if (allow.length || deny.length) {
      if (hasEveryone) this.add('info', 'permissions.legacyDropped', path);
      else {
        roles.push([EVERYONE_KEY, { allow, deny }]);
        this.add(topRole ? 'info' : 'warning', topRole ? 'permissions.legacyToEveryone' : 'permissions.legacyToEveryoneAll', path);
      }
    }
    if (topRole) {
      const patched: string[] = [];
      for (const [name, r] of roles) {
        if (isEveryoneRole(name, guildId)) continue;
        const ra = list(r.allow);
        const rd = list(r.deny);
        if (ra.includes('*') || rd.includes('*')) continue;
        r.deny = [...rd, '*'];
        patched.push(name);
      }
      this.add('info', 'permissions.legacyTopRole', path, { roles: patched.join(', ') || '—' });
    }
    this.add('info', 'permissions.legacyRemoved', path);
  }

  /** Migrations for configs written by mod versions <= 2.7.0 (DiscordGuildsConfig.migrate*). */
  private migrateGuild(g: Obj, path: string) {
    const sc = g.slashCommands;
    if (isObj(sc)) {
      if (typeof sc.enableSlashCommands === 'boolean') {
        g.enableSlashCommands = sc.enableSlashCommands;
        this.add('info', 'toml.migrated', `${path}.enableSlashCommands`, { from: 'slashCommands.enableSlashCommands', to: 'enableSlashCommands' });
      }
      if (Array.isArray(sc.slashCommandAllowedRoles) && sc.slashCommandAllowedRoles.length > 0) {
        const perms = isObj(g.slashCommandPermissions) ? g.slashCommandPermissions : (g.slashCommandPermissions = {});
        for (const role of sc.slashCommandAllowedRoles) (perms as Obj)[String(role)] = { allow: ['*'] };
        this.add('info', 'toml.migrated', `${path}.slashCommandPermissions`, { from: 'slashCommands.slashCommandAllowedRoles', to: 'slashCommandPermissions' });
      }
      delete g.slashCommands;
    }
    const co = g.channelOverrides;
    if (isObj(co) && 'screenshotsChannelId' in co) {
      co.imagesChannelId = co.screenshotsChannelId;
      delete co.screenshotsChannelId;
      this.add('info', 'toml.migrated', `${path}.channelOverrides.imagesChannelId`, { from: 'channelOverrides.screenshotsChannelId', to: 'channelOverrides.imagesChannelId' });
    }
  }
}

function retainChannelComments(text: string, guilds: Guild[]) {
  let guildIndex = -1;
  let slots: Map<string, Guild['modChannels'][number]> | undefined;
  let comments: string[] = [];
  let multiline = '';
  for (const line of text.split(/\r?\n/)) {
    const token = line.trim();
    if (multiline) {
      if (token.endsWith(multiline)) multiline = '';
      continue;
    }
    if (token.startsWith('#')) {
      comments.push(token);
      continue;
    }
    if (token.startsWith('[[') || token.startsWith('[')) {
      slots = undefined;
      if (/^\[\[guilds\]\]\s*(?:#.*)?$/.test(token)) guildIndex++;
      if (/^\[guilds\.modChannels\]\s*(?:#.*)?$/.test(token)) {
        slots = new Map(guilds[guildIndex]?.modChannels.map(row => [row.key, row]));
      }
    } else if (slots && comments.length && token.includes('=')) {
      // NightConfig quotes modid:name, which contains no TOML escapes.
      const key = /^["']([a-z][a-z0-9_-]*:[a-z0-9_-]+)["']\s*=/.exec(token)?.[1];
      const row = key && slots.get(key);
      if (row) row.comment = comments;
    }
    const start = /=\s*("""|'{3})/.exec(token);
    if (start && !token.slice(start.index + start[0].length).includes(start[1])) multiline = start[1];
    comments = [];
  }
}

function valueEq(a: unknown, b: unknown): boolean {
  return Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => x === b[i]) : a === b;
}

/**
 * Parse a mod config file into a model. Unknown keys are dropped (reported as warnings),
 * old keys are migrated like the mod does, invalid values are kept so validation can flag them.
 */
export function importToml(schema: Schema, text: string): ImportResult {
  let raw: Obj;
  try {
    raw = parse(text, { integersAsBigInt: 'asNeeded' }) as Obj;
  } catch (e) {
    const err = e as Partial<TomlError> & Error;
    return {
      model: null,
      issues: [{ severity: 'error', code: 'toml.syntax', path: '', params: { message: err.message.split('\n')[0], line: err.line ?? 0, column: err.column ?? 0 } }],
    };
  }

  const imp = new Importer(schema);
  const model = createModel(schema.file, schema, { guilds: 0 });

  // sections first: they may consume (migrate) keys from the root object
  for (const section of schema.sections) {
    const v = raw[section.id];
    if (v === undefined) continue;
    if (!isObj(v)) {
      imp.add('error', 'toml.typeMismatch', section.id, { expected: 'table', actual: Array.isArray(v) ? 'array' : typeof v });
      continue;
    }
    imp.table(section, v, raw, section.id, model.values[section.id]);
  }

  // root parameters; leftovers are deprecated / unknown
  const sectionIds = new Set([...schema.sections.map((s) => s.id), ...(schema.guild ? ['guilds'] : [])]);
  const rootOwn: Obj = {};
  for (const [k, v] of Object.entries(raw)) if (!sectionIds.has(k)) rootOwn[k] = v;
  const deprecated = new Set(schema.deprecatedRootKeys);
  const rootKnown = new Set(schema.root.params.map((p) => p.key));
  imp.table(schema.root, rootOwn, undefined, '', model.values['']);
  // imp.table already reported leftovers as unknown; re-classify the ones the mod deletes on load
  imp.issues = imp.issues.map((i) =>
    i.code === 'toml.unknownKey' && deprecated.has(i.path) && !rootKnown.has(i.path) ? { ...i, severity: 'info', code: 'toml.deprecatedKey' } : i,
  );

  if (schema.guild && raw.guilds !== undefined) {
    if (!Array.isArray(raw.guilds) || !raw.guilds.every(isObj)) {
      imp.add('error', 'toml.typeMismatch', 'guilds', { expected: 'array of tables', actual: Array.isArray(raw.guilds) ? 'array' : typeof raw.guilds });
    } else {
      model.guilds = (raw.guilds as Obj[]).map((g, i) => imp.guild(g, i));
      retainChannelComments(text, model.guilds);
    }
  }
  return { model, issues: imp.issues };
}
