export type ConfigFile = 'common' | 'client';

export type Value = string | number | boolean | string[];
export type ValueType = 'string' | 'int' | 'boolean' | 'string[]';

/** Which editor / validator a parameter uses. */
export type ParamKind =
  | 'boolean'
  | 'int'
  | 'text'
  | 'secret'
  | 'locale'
  | 'url'
  | 'enum'
  | 'selector'
  | 'log-pattern'
  | 'snowflake'
  | 'channel-override'
  | 'mc-template'
  | 'json-template'
  | 'str-template'
  | 'color-gradient'
  | 'string-list'
  | 'command-list';

export type MigrationTransform = 'screenshotUrlToImageUrl';

export interface Migration {
  /** Old key name. */
  from: string;
  /** Old key lives in the parent table (mod: migrateFromParent). */
  fromParent?: boolean;
  transform?: MigrationTransform;
}

export interface ParamDef {
  key: string;
  /** Dotted path, e.g. "discordChatStyle.discordPlayerMessageStyle" ("" section = root). */
  path: string;
  type: ValueType;
  default: Value;
  /** Comment lines exactly as written by the mod, including the leading "#". Use commentText() for display. null = no comment. */
  comment: string[] | null;
  range?: { min: number; max: number };
  enum?: string[];
  enumIgnoreCase?: boolean;
  kind: ParamKind;
  /** Placeholders from the "Parameters:" comment line (without braces). */
  placeholders?: string[];
  /** Supported substitutions hidden from the editor’s insertion buttons. */
  hiddenPlaceholders?: string[];
  migrations?: Migration[];
  /** Old default values that the mod silently replaces with the current default. */
  legacyDefaults?: Value[];
  /** If true, an empty/blank value is exported as the default (mirrors the mod). */
  emptyMeansDefault: boolean;
}

export interface TableDef {
  /** "" for the root table. */
  id: string;
  comment: string[] | null;
  params: ParamDef[];
}

export interface GuildSchema {
  comment: string[] | null;
  params: ParamDef[];
  linking: TableDef;
  modChannelsComment: string[] | null;
  roleMappingComment: string[] | null;
  slash: TableDef;
  role: TableDef;
  overrides: TableDef;
}

export interface Schema {
  version: string;
  file: ConfigFile;
  root: TableDef;
  sections: TableDef[];
  guild: GuildSchema | null;
  /** Root keys removed by the mod (see ConfigManager.removeDeprecatedParameters). */
  deprecatedRootKeys: string[];
}

// ---- Model ---------------------------------------------------------------

export interface Role {
  name: string;
  allow: string[];
  deny: string[];
}

export interface MapEntry { key: string; value: string; comment?: string[] }
export interface Guild {
  linking: Record<string, Value | undefined>;
  modChannels: MapEntry[];
  roleSyncMapping: MapEntry[];
  /** Client-side id for stable UI keys; never exported. */
  uid: string;
  params: Record<string, Value | undefined>;
  /** /cmd permissions: only role sections (mod >= 2.9.0; mode/allow/deny were removed). */
  slash: { roles: Role[] };
  /** duplicateMessages + one entry per channel category. */
  overrides: Record<string, Value | undefined>;
}

export interface ConfigModel {
  file: ConfigFile;
  /** sectionId -> key -> value. undefined / missing = "use default". Root section id is "". */
  values: Record<string, Record<string, Value | undefined>>;
  guilds: Guild[];
}

// ---- Issues ----------------------------------------------------------------

export type Severity = 'error' | 'warning' | 'info';

export interface Issue {
  severity: Severity;
  /** Stable machine code; the UI maps it to a translated message. */
  code: string;
  /** Location, e.g. "discordChatStyle.discordPlayerMessageStyle" or "guilds[0].guildId". */
  path: string;
  params?: Record<string, string | number>;
}
