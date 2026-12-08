import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createModel, exportToml, getSchema, importToml, validateModel, detectFileKind, hasErrors } from '../src/core';
import type { Issue } from '../src/core';

const fixture = (f: string) => readFileSync(new URL(`../fixtures/discord_chat_mod-${f}.toml`, import.meta.url), 'utf8');
const withoutHeader = (s: string) => s.slice(s.indexOf('\n', s.indexOf('# └')) + 1).replace(/^\r?\n/, '');
const lf = (s: string) => s.replace(/\r\n/g, '\n');
const common = getSchema('common');
const client = getSchema('client');
const codes = (issues: Issue[]) => issues.map((i) => `${i.severity}:${i.code}@${i.path}`);

describe('import', () => {
  it('common default file: no import issues, export preserves everything after the mod header', () => {
    const { model, issues } = importToml(common, fixture('common'));
    expect(issues).toEqual([]);
    expect(exportToml(common, model!)).toBe(lf(withoutHeader(fixture('common'))));
  });

  it('client default file round-trips', () => {
    const { model, issues } = importToml(client, fixture('client'));
    expect(issues).toEqual([]);
    expect(exportToml(client, model!)).toBe(lf(withoutHeader(fixture('client'))));
  });

  it('imported default config has no validation errors (only "fill me in" warnings)', () => {
    const { model } = importToml(common, fixture('common'));
    const issues = validateModel(common, model!);
    expect(hasErrors(issues)).toBe(false);
    expect(codes(issues).sort()).toEqual(['warning:guild.defaultChannelEmpty@guilds[0].defaultChannelId', 'warning:guild.idEmpty@guilds[0].guildId', 'warning:token.empty@discordBotToken'].sort());
  });

  it('detects the file kind', () => {
    expect(detectFileKind(fixture('common'), { common, client })).toBe('common');
    expect(detectFileKind(fixture('client'), { common, client })).toBe('client');
    expect(detectFileKind('foo = 1', { common, client })).toBeNull();
  });

  it('reports TOML syntax errors with a position', () => {
    const r = importToml(common, 'discordBotToken = "abc');
    expect(r.model).toBeNull();
    expect(r.issues[0]).toMatchObject({ severity: 'error', code: 'toml.syntax' });
    expect(r.issues[0].params?.line).toBeGreaterThan(0);
  });

  it('drops unknown keys with a warning and keeps known ones', () => {
    const { model, issues } = importToml(common, `
modLocale = "ru_ru"
bogusRoot = 1
[logsConfig]
logDiscordMessages = false
bogusLog = "x"
[[guilds]]
guildId = "123456789012345678"
mystery = true
[guilds.channelOverrides]
deathsChannelId = "-1"
nopeChannelId = "1"
`);
    expect(codes(issues)).toEqual([
      'warning:toml.unknownKey@logsConfig.bogusLog',
      'warning:toml.unknownKey@bogusRoot',
      'warning:toml.unknownKey@guilds[0].mystery',
      'warning:toml.unknownKey@guilds[0].channelOverrides.nopeChannelId',
    ]);
    expect(model!.values[''].modLocale).toBe('ru_ru');
    expect(model!.values.logsConfig.logDiscordMessages).toBe(false);
    expect(model!.guilds[0].overrides.deathsChannelId).toBe('-1');
    expect(exportToml(common, model!)).not.toContain('bogus');
  });

  it('keeps out-of-range values so validation can flag them (no silent clamping)', () => {
    const { model } = importToml(common, 'utcOffsetHours = 99\n[discordProxyConfig]\nproxyPort = 70000\n');
    expect(model!.values[''].utcOffsetHours).toBe(99);
    const errs = validateModel(common, model!).filter((i) => i.severity === 'error');
    expect(codes(errs)).toEqual(['error:value.range@utcOffsetHours', 'error:value.range@discordProxyConfig.proxyPort']);
  });

  it('flags values of the wrong type', () => {
    const { model, issues } = importToml(common, 'utcOffsetHours = "three"\nmentionBots = 1\n');
    expect(codes(issues)).toEqual(['error:toml.typeMismatch@utcOffsetHours', 'error:toml.typeMismatch@mentionBots']);
    expect(model!.values[''].utcOffsetHours).toBeUndefined();
  });
});

describe('migrations (mirror of the mod)', () => {
  it('moves logging keys from the file root into [logsConfig]', () => {
    const { model, issues } = importToml(common, `
logDiscordMessages = false
commandLogMinPermissionLevel = 3
serverLogsCommandsOnly = true
[logsConfig]
commandLogEnabled = true
`);
    expect(model!.values.logsConfig).toMatchObject({ logDiscordMessages: false, commandLogMinPermissionLevel: 3, commandLogEnabled: true });
    expect(codes(issues)).toContain('info:toml.migrated@logsConfig.logDiscordMessages');
    expect(codes(issues)).toContain('info:toml.deprecatedKey@serverLogsCommandsOnly');
    const out = exportToml(common, model!);
    expect(out.match(/^logDiscordMessages/m)).toBeNull(); // not left at the root
  });

  it('screenshot -> image style keys, replacing {screenshot_url}', () => {
    const { model } = importToml(common, `
[discordChatStyle]
discordScreenshotMessageStyle = '''
{"content": "{screenshot_url}"}
'''
discordGuildForwardedMessageUserNameStyle = "{user}"
`);
    expect(model!.values.discordChatStyle.discordImageMessageStyle).toContain('{image_url}');
    expect(model!.values.discordChatStyle.discordImageMessageStyle).not.toContain('screenshot');
    expect(model!.values.discordChatStyle.discordGuildForwardedMessageWebhookUsernameStyle).toBe('{user}');
  });

  it('upgrades legacy default of tell styles to the current default', () => {
    const { model, issues } = importToml(common, `
[minecraftChatStyle]
minecraftTellMessageSentStyle = "<grey>*{commands.message.display.outgoing} {receiver}: {message}*<grey/>"
`);
    expect(model!.values.minecraftChatStyle.minecraftTellMessageSentStyle).toBeUndefined();
    expect(codes(issues)).toEqual(['info:toml.legacyDefault@minecraftChatStyle.minecraftTellMessageSentStyle']);
  });

  it('guild migrations: slashCommands section and screenshotsChannelId', () => {
    const { model, issues } = importToml(common, `
[[guilds]]
guildId = "111111111111111111"
[guilds.slashCommands]
enableSlashCommands = false
slashCommandAllowedRoles = ["Admin", "Mod"]
[guilds.channelOverrides]
screenshotsChannelId = "222222222222222222"
`);
    const g = model!.guilds[0];
    expect(g.params.enableSlashCommands).toBe(false);
    expect(g.slash.roles).toEqual([
      { name: 'Admin', allow: ['*'], deny: [] },
      { name: 'Mod', allow: ['*'], deny: [] },
    ]);
    expect(g.overrides.imagesChannelId).toBe('222222222222222222');
    expect(issues.filter((i) => i.code === 'toml.migrated')).toHaveLength(3);
    expect(issues.some((i) => i.severity !== 'info')).toBe(false);
  });
});

describe('guilds', () => {
  const text = `
discordBotToken = "x"
[[guilds]]
guildId = "111111111111111111"
defaultChannelId = "222222222222222222"
[guilds.slashCommandPermissions."Moderator Team"]
allow = ["kick"]
deny = ["kick"]
[guilds.slashCommandPermissions.123456789012345678]
allow = ["*"]
deny = ["stop"]
[guilds.channelOverrides]
duplicateMessages = true
DEATHSCHANNELID = "333333333333333333"

[[guilds]]
guildId = "111111111111111111"
`;
  it('imports roles (quoted names, numeric ids), case-insensitive channel keys', () => {
    const { model, issues } = importToml(common, text);
    expect(issues).toEqual([]);
    const g = model!.guilds[0];
    expect(g.slash.roles.map((r) => r.name).sort()).toEqual(['123456789012345678', 'Moderator Team']);
    expect(g.overrides.deathsChannelId).toBe('333333333333333333');
    expect(g.overrides.duplicateMessages).toBe(true);
  });

  it('exports roles with quoted keys and round-trips', () => {
    const { model } = importToml(common, text);
    const out = exportToml(common, model!);
    expect(out).toContain('[guilds.slashCommandPermissions."Moderator Team"]');
    expect(out).toMatch(/\[guilds\.slashCommandPermissions\]\n\n\t\t# Role-specific/); // no mode/allow/deny of its own
    const again = importToml(common, out);
    expect(again.issues).toEqual([]);
    expect(exportToml(common, again.model!)).toBe(out);
  });

  it('validates duplicates and permissions', () => {
    const { model } = importToml(common, text);
    const c = codes(validateModel(common, model!));
    expect(c).toContain('error:guild.duplicateId@guilds[1].guildId');
    expect(c).toContain('info:permissions.denyWins@guilds[0].slashCommandPermissions.roles[0]');
    expect(c).not.toContain('warning:token.empty@discordBotToken');
  });

  it('rejects empty / duplicate role names ("allow" is a valid role name now)', () => {
    const schema = common;
    const model = createModel('common', schema);
    model.guilds[0].slash.roles = [
      { name: 'allow', allow: [], deny: [] },
      { name: '', allow: [], deny: [] },
      { name: 'X', allow: [], deny: [] },
      { name: 'X', allow: [], deny: [] },
    ];
    const c = codes(validateModel(schema, model));
    expect(c.some((x) => x.includes('roles[0]'))).toBe(false);
    expect(c).toContain('error:role.nameEmpty@guilds[0].slashCommandPermissions.roles[1].name');
    expect(c).toContain('error:role.duplicate@guilds[0].slashCommandPermissions.roles[3].name');
  });
});
