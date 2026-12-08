import { effectiveValue, valuesEqual } from './model';
import type { ConfigModel, Guild, ParamDef, Schema, TableDef, Value } from './types';

export interface ExportOptions {
  /** Write the mod's comments above every parameter (default true). */
  comments?: boolean;
  /** Line endings (default "lf"). The mod reads both. */
  eol?: 'lf' | 'crlf';
  /** Skip parameters equal to their default; the mod restores them on start (default false). */
  omitDefaults?: boolean;
}

const BARE_KEY = /^[A-Za-z0-9_-]+$/;

export function tomlKey(key: string): string {
  return BARE_KEY.test(key) ? key : tomlBasicString(key);
}

function escapeChar(c: string): string {
  switch (c) {
    case '\\': return '\\\\';
    case '"': return '\\"';
    case '\n': return '\\n';
    case '\r': return '\\r';
    case '\t': return '\\t';
    case '\b': return '\\b';
    case '\f': return '\\f';
    default: return '\\u' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0');
  }
}

export function tomlBasicString(s: string): string {
  return '"' + s.replace(/[\\"\u0000-\u001f\u007f]/g, escapeChar) + '"';
}

/** Multi-line basic string in the layout the mod writes: `"""` newline, body, closing `"""` on its own line. */
export function tomlMultilineString(s: string): string {
  const body = s
    .replace(/\\/g, '\\\\')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, escapeChar)
    .replace(/"{3,}/g, (m) => m.replace(/"/g, '\\"'))
    .replace(/"$/, '\\"');
  return '"""\n' + body + '"""';
}

function formatValue(def: ParamDef, v: Value): string {
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return '[' + v.map(tomlBasicString).join(', ') + ']';
  if (def.kind === 'json-template') return tomlMultilineString(v.endsWith('\n') ? v : v + '\n');
  return tomlBasicString(v);
}

class Writer {
  lines: string[] = [];
  constructor(private opts: Required<ExportOptions>) {}

  get omitDefaults() { return this.opts.omitDefaults; }
  blank() {
    this.lines.push('');
  }
  comment(lines: string[] | null, depth: number) {
    if (!this.opts.comments || !lines) return;
    const pad = '\t'.repeat(depth);
    for (const l of lines) this.lines.push(pad + l);
  }
  header(path: string, array: boolean, depth: number) {
    const pad = '\t'.repeat(depth);
    this.lines.push(array ? `${pad}[[${path}]]` : `${pad}[${path}]`);
  }
  param(def: ParamDef, raw: Value | undefined, depth: number) {
    const value = effectiveValue(def, raw);
    if (this.opts.omitDefaults && valuesEqual(value, def.default)) return;
    this.comment(def.comment, depth);
    this.lines.push(`${'\t'.repeat(depth)}${def.key} = ${formatValue(def, value)}`);
  }
}

function writeTableParams(w: Writer, table: TableDef, values: Record<string, Value | undefined> | undefined, depth: number) {
  for (const p of table.params) w.param(p, values?.[p.key], depth);
}

function writeMap(w: Writer, section: string, key: string, entries: Guild['modChannels'], comment: string[] | null, depth: number) {
  if (!entries.length && w.omitDefaults) return;
  w.blank();
  w.comment(comment, depth);
  w.header(section + '.' + key, false, depth);
  for (const row of entries) {
    w.comment(row.comment ?? null, depth + 1);
    w.lines.push(`${'\t'.repeat(depth + 1)}${tomlKey(row.key.trim())} = ${tomlBasicString(row.value.trim())}`);
  }
}

function writeGuild(w: Writer, schema: Schema, g: Guild) {
  const gs = schema.guild!;
  w.blank();
  w.comment(gs.comment, 0);
  w.header('guilds', true, 0);
  for (const p of gs.params) w.param(p, g.params[p.key], 1);

  // [guilds.slashCommandPermissions]
  w.blank();
  w.comment(gs.slash.comment, 1);
  w.header('guilds.slashCommandPermissions', false, 1);
  g.slash.roles.forEach((role, i) => {
    w.blank();
    if (i === 0) w.comment(gs.role.comment, 2);
    w.header(`guilds.slashCommandPermissions.${tomlKey(role.name)}`, false, 2);
    writeTableParams(w, gs.role, { allow: role.allow, deny: role.deny }, 3);
  });

  // [guilds.channelOverrides]
  w.blank();
  w.comment(gs.overrides.comment, 1);
  w.header('guilds.channelOverrides', false, 1);
  writeTableParams(w, gs.overrides, g.overrides, 2);
  w.blank();
  w.comment(gs.linking.comment, 1);
  w.header(gs.linking.id, false, 1);
  writeTableParams(w, gs.linking, g.linking, 2);
  writeMap(w, gs.linking.id, 'roleSyncMapping', g.roleSyncMapping, gs.roleMappingComment, 2);
  writeMap(w, 'guilds', 'modChannels', g.modChannels, gs.modChannelsComment, 1);
}

/** Serialize a model into the mod's TOML layout (comments, tab indentation, `"""` JSON templates). */
export function exportToml(schema: Schema, model: ConfigModel, options: ExportOptions = {}): string {
  const opts: Required<ExportOptions> = { comments: true, eol: 'lf', omitDefaults: false, ...options };
  const w = new Writer(opts);

  writeTableParams(w, schema.root, model.values[''], 0);
  for (const section of schema.sections) {
    w.blank();
    w.comment(section.comment, 0);
    w.header(section.id, false, 0);
    writeTableParams(w, section, model.values[section.id], 1);
  }
  if (schema.guild) for (const g of model.guilds) writeGuild(w, schema, g);

  // a file that starts with a blank line (no root params) would look odd
  while (w.lines.length && w.lines[0] === '') w.lines.shift();
  return w.lines.join(opts.eol === 'crlf' ? '\r\n' : '\n') + (opts.eol === 'crlf' ? '\r\n' : '\n');
}
