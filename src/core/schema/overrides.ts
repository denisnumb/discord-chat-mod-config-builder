import type { Migration, ParamKind, Value } from '../types';

/**
 * Everything the mod's config file cannot tell us: widgets, enums, extra ranges,
 * migrations and legacy defaults. Keys are "<section>.<key>" ("" section = root).
 * Source of truth for the rules: config/configs/*.java of the mod (branch 1.21.11).
 */
export interface ParamOverride {
  kind?: ParamKind;
  range?: { min: number; max: number };
  enum?: string[];
  enumIgnoreCase?: boolean;
  placeholders?: string[];
  /** Supported substitutions hidden from the editor’s insertion buttons. */
  hiddenPlaceholders?: string[];
  migrations?: Migration[];
  legacyDefaults?: Value[];
}

const parentMigration = (key: string): Migration[] => [{ from: key, fromParent: true }];

export const PARAM_OVERRIDES: Record<string, ParamOverride> = {
  // --- root
  'discordBotToken': { kind: 'secret' },
  'modLocale': { kind: 'locale' },

  // --- logsConfig (all keys used to live in the file root: migrateFromParent)
  'logsConfig.logDiscordMessages': { migrations: parentMigration('logDiscordMessages') },
  'logsConfig.logDiscordErrorsToServerChat': { migrations: parentMigration('logDiscordErrorsToServerChat') },
  'logsConfig.discordErrorsChatPlayerSelector': { kind: 'selector', migrations: parentMigration('discordErrorsChatPlayerSelector') },
  'logsConfig.serverLogsToDiscordEnabled': { migrations: parentMigration('serverLogsToDiscordEnabled') },
  'logsConfig.serverLogsToDiscordLoggingLevel': {
    kind: 'enum',
    enum: ['INFO', 'WARN', 'ERROR'],
    enumIgnoreCase: true, // mod: value.matches("(?i)^(INFO|WARN|ERROR)$")
    migrations: parentMigration('serverLogsToDiscordLoggingLevel'),
  },
  'logsConfig.serverLogsPattern': { kind: 'log-pattern', migrations: parentMigration('serverLogsPattern') },
  'logsConfig.commandLogEnabled': { migrations: parentMigration('commandLogEnabled') },
  'logsConfig.commandLogMinPermissionLevel': { range: { min: 0, max: 4 }, migrations: parentMigration('commandLogMinPermissionLevel') },
  'logsConfig.commandLogIgnoredCommands': { kind: 'command-list', migrations: parentMigration('commandLogIgnoredCommands') },

  // --- webhookModeConfig
  'webhookModeConfig.webhookServerAvatarUrl': { kind: 'url' },
  'webhookModeConfig.webhookPlayerAvatarUrl': { kind: 'url' },
  'webhookModeConfig.webhookPlayerDefaultAvatarUrl': { kind: 'url' },

  // --- discordProxyConfig
  'discordProxyConfig.proxyPort': { range: { min: 0, max: 65535 } },
  'discordProxyConfig.proxyPassword': { kind: 'secret' },

  // --- minecraftChatStyle (tell messages: old defaults are silently upgraded by the mod)
  'minecraftChatStyle.minecraftTellMessageSentStyle': {
    legacyDefaults: ['<grey>*{commands.message.display.outgoing} {receiver}: {message}*<grey/>'],
  },
  'minecraftChatStyle.minecraftTellMessageReceivedStyle': {
    legacyDefaults: ['<grey>*{sender} {commands.message.display.incoming}: {message}*<grey/>'],
  },

  permissionsProvider: { kind: 'enum', enum: ['auto', 'luckperms', 'ftbranks', 'none'], enumIgnoreCase: true },
  'accountLinking.roleSyncDirection': { kind: 'enum', enum: ['DISCORD_TO_MINECRAFT', 'MINECRAFT_TO_DISCORD'], enumIgnoreCase: true },
  'api.maxMessagesPerMinutePerMod': { range: { min: 0, max: 10000 } },
  'guilds.accountLinking.nicknameTemplate': { kind: 'str-template', placeholders: ['player', 'user', 'timestamp', 'datetime'], hiddenPlaceholders: ['timestamp', 'datetime'] },
  'webMap.webMapLinkTemplate': { kind: 'str-template', placeholders: ['world', 'x', 'y', 'z', 'timestamp', 'datetime'], hiddenPlaceholders: ['timestamp', 'datetime'] },
  'discordChatStyle.discordXaeroWaypointStyle': { placeholders: ['waypoint', 'dimension', 'x', 'y', 'z', 'timestamp', 'datetime'] },

  // --- discordChatStyle
  // Minecraft death sub-styles: each has its own set (MessageTypes.DeathCause/DiedEntity/KillerEntity/KillerWeapon),
  // the shared "Parameters:" comment line in the default file is the union and would be wrong here.
  'minecraftChatStyle.minecraftPlayerDeathCauseStyle': { placeholders: ['death_cause', 'x', 'y', 'z', 'dimension'] },
  'minecraftChatStyle.minecraftPlayerDeathNameStyle': { placeholders: ['player'] },
  'minecraftChatStyle.minecraftPlayerDeathSecondEntityNameStyle': { placeholders: ['second_entity'] },
  'minecraftChatStyle.minecraftPlayerDeathWeaponStyle': { placeholders: ['item'] },
  // The Discord ones are StringTemplates: every parameter of the message type is substituted (see StringTemplate), including time.
  'discordChatStyle.discordPlayerDeathCauseStyle': { placeholders: ['death_cause', 'timestamp', 'datetime'] },
  'discordChatStyle.discordPlayerDeathNameStyle': {
    placeholders: ['player', 'prefix', 'suffix', 'player_avatar_url', 'x', 'y', 'z', 'dimension', 'timestamp', 'datetime'],
  },
  'discordChatStyle.discordPlayerDeathSecondEntityStyle': { placeholders: ['second_entity', 'timestamp', 'datetime'] },
  'discordChatStyle.discordPlayerDeathWeaponStyle': { placeholders: ['item', 'timestamp', 'datetime'] },
  'discordChatStyle.discordPinnedStatusMessagePlayerListNicknameStyle': { placeholders: ['player', 'counter', 'timestamp', 'datetime'] },
  'discordChatStyle.discordImageMessageStyle': {
    migrations: [{ from: 'discordScreenshotMessageStyle', transform: 'screenshotUrlToImageUrl' }],
  },
  'discordChatStyle.discordImageMessageWebhookStyle': {
    migrations: [{ from: 'discordScreenshotMessageWebhookStyle', transform: 'screenshotUrlToImageUrl' }],
  },
  'discordChatStyle.discordGuildForwardedMessageWebhookUsernameStyle': {
    placeholders: ['member', 'user', 'guild', 'timestamp', 'datetime'],
    migrations: [{ from: 'discordGuildForwardedMessageUserNameStyle' }],
  },

  // --- [[guilds]]
  'guilds.guildId': { kind: 'snowflake' },
  'guilds.defaultChannelId': { kind: 'snowflake' },
  'guilds.serverLogsChannelId': { kind: 'snowflake' },
  'guilds.slashCommandPermissions.ExampleRole.allow': { kind: 'command-list' },
  'guilds.slashCommandPermissions.ExampleRole.deny': { kind: 'command-list' },
};

/** All keys under [guilds.channelOverrides] except duplicateMessages are channel ids. */
export const CHANNEL_OVERRIDE_KIND: ParamKind = 'channel-override';

/** Root keys that older mod versions wrote and the mod now deletes on load. */
export const DEPRECATED_ROOT_KEYS = [
  'discordChannelId',
  'channelOverrides',
  'enablePinnedStatusMessage',
  'serverLogsChannelId',
  'logDiscordMessages',
  'logDiscordErrorsToServerChat',
  'discordErrorsChatPlayerSelector',
  'serverLogsToDiscordLoggingLevel',
  'serverLogsPattern',
  'commandLogEnabled',
  'commandLogMinPermissionLevel',
  'commandLogIgnoredCommands',
  'serverLogsCommandsOnly',
  'slashCommandAllowedRoles',
  'enableSlashCommands',
];
