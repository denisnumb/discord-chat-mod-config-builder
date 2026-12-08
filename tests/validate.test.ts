import { describe, expect, it } from 'vitest';
import {
  analyzeColor, analyzeGradient, availablePlaceholders, createModel, effectiveValue, getSchema, parseTemplateJson,
  unknownPlaceholders, validateModel, exportToml, importToml,
} from '../src/core';
import type { Issue } from '../src/core';

const common = getSchema('common');
const client = getSchema('client');
const param = (path: string) => [...common.root.params, ...common.sections.flatMap((s) => s.params)].find((p) => p.path === path)!;
const codes = (issues: Issue[]) => issues.map((i) => `${i.severity}:${i.code}@${i.path}`);

function withValue(section: string, key: string, value: unknown) {
  const m = createModel('common', common);
  (m.values[section] as Record<string, unknown>)[key] = value;
  return validateModel(common, m).filter((i) => !['token.empty', 'guild.idEmpty', 'guild.defaultChannelEmpty'].includes(i.code));
}

describe('schema', () => {
  it('has the expected parameter counts', () => {
    expect(common.root.params).toHaveLength(7);
    expect(Object.fromEntries(common.sections.map((s) => [s.id, s.params.length]))).toEqual({
      logsConfig: 9, webhookModeConfig: 6, discordProxyConfig: 4, minecraftChatStyle: 19, discordChatStyle: 31, webMap: 2, accountLinking: 6, api: 5,
    });
    expect(common.sections.find((s) => s.id === 'discordChatStyle')!.params.filter((p) => p.kind === 'json-template')).toHaveLength(23);
    expect(common.guild!.params).toHaveLength(5);
    expect(common.guild!.overrides.params.filter((p) => p.kind === 'channel-override')).toHaveLength(11);
    expect(client.root.params).toHaveLength(8);
  });
  it('reads ranges from the mod comments and adds the missing one', () => {
    expect(param('utcOffsetHours').range).toEqual({ min: -12, max: 14 });
    expect(param('discordProxyConfig.proxyPort').range).toEqual({ min: 0, max: 65535 });
    expect(param('logsConfig.commandLogMinPermissionLevel').range).toEqual({ min: 0, max: 4 });
    expect(client.root.params.find((p) => p.key === 'imageLoadTimeout')!.range).toEqual({ min: 5, max: 300 });
  });
});

describe('placeholders', () => {
  it('minecraft styles: listed + time + coordinates when {player} is present', () => {
    const p = availablePlaceholders(param('minecraftChatStyle.minecraftPlayerMessageStyle'));
    expect(p).toEqual(expect.arrayContaining(['player', 'message', 'HH', 'MM', 'SS', 'x', 'y', 'z', 'dimension']));
    const noPlayer = availablePlaceholders(param('minecraftChatStyle.minecraftTellMessageReceivedStyle'));
    expect(noPlayer).toContain('sender');
    expect(noPlayer).not.toContain('x');
  });
  it('death sub-styles have their own placeholder sets (as in the Java message types)', () => {
    expect(param('minecraftChatStyle.minecraftPlayerDeathWeaponStyle').placeholders).toEqual(['item']);
    expect(param('minecraftChatStyle.minecraftPlayerDeathCauseStyle').placeholders).toEqual(['death_cause', 'x', 'y', 'z', 'dimension']);
    expect(availablePlaceholders(param('minecraftChatStyle.minecraftPlayerDeathNameStyle'))).toEqual(expect.arrayContaining(['player', 'x', 'dimension', 'HH']));
    expect(param('discordChatStyle.discordPlayerDeathWeaponStyle').placeholders).toEqual(['item', 'timestamp', 'datetime']);
    expect(availablePlaceholders(param('discordChatStyle.discordPlayerDeathNameStyle'))).toEqual(
      expect.arrayContaining(['player', 'player_avatar_url', 'x', 'y', 'z', 'dimension', 'timestamp', 'datetime']));
  });
  it('discord json styles get timestamp/datetime and player extras', () => {
    const p = availablePlaceholders(param('discordChatStyle.discordPlayerJoinedStyle'));
    expect(p).toEqual(expect.arrayContaining(['player', 'multiplayer.player.joined', 'timestamp', 'datetime', 'player_avatar_url', 'x']));
  });
  it('finds unknown placeholders once each', () => {
    expect(unknownPlaceholders(param('minecraftChatStyle.minecraftPlayerMessageStyle'), '<{player}> {mesage} {mesage} {HH}')).toEqual(['mesage']);
  });
});

describe('colors (mirror of ColorUtils.parseColor)', () => {
  it('accepts lowercase names and 6-digit hex', () => {
    expect(analyzeColor('red')).toMatchObject({ value: 0xff5555, clean: true });
    expect(analyzeColor('#00B7FF')).toMatchObject({ value: 0x00b7ff, canonical: '#00b7ff', clean: false });
  });
  it('rejects capitalised names like the mod does, but suggests the fix', () => {
    expect(analyzeColor('Red')).toMatchObject({ value: null, problems: ['nameCase'], canonical: 'red' });
    expect(analyzeColor('gray').value).toBeNull(); // the mod only knows "grey"
  });
  it('#fff is NOT white for the mod', () => {
    expect(analyzeColor('#fff')).toMatchObject({ value: 0x000fff, problems: ['shortHex'], canonical: '#ffffff' });
  });
  it('gradient lists: no trimming in the mod, builder can normalise', () => {
    expect(analyzeGradient('#00b7ff')).toMatchObject({ acceptedAsIs: true });
    const g = analyzeGradient('#ff0000; Blue');
    expect(g.acceptedAsIs).toBe(false);
    expect(g.normalized).toBe('#ff0000;blue');
    expect(analyzeGradient('#ff0000;nope').normalized).toBeUndefined();
  });
});

describe('json templates', () => {
  it('accepts raw line breaks inside strings (Gson leniency used by the mod default)', () => {
    expect(parseTemplateJson('{"content": "a\nb"}')).toEqual({ content: 'a\nb' });
    expect(() => parseTemplateJson('{"content": }')).toThrow();
  });
  const key = 'discordPlayerMessageStyle';
  it('blank = default, no issues', () => {
    expect(withValue('discordChatStyle', key, '  \n ')).toEqual([]);
  });
  it('syntax error / not an object / missing content+embed are errors', () => {
    expect(codes(withValue('discordChatStyle', key, '{"content": }'))).toEqual([`error:json.syntax@discordChatStyle.${key}`]);
    expect(codes(withValue('discordChatStyle', key, '[1]'))).toEqual([`error:json.notObject@discordChatStyle.${key}`]);
    expect(codes(withValue('discordChatStyle', key, '{"foo": 1}'))).toEqual([`error:json.missingKeys@discordChatStyle.${key}`]);
  });
  it('warns on unknown placeholders and bad embed colors', () => {
    const c = codes(withValue('discordChatStyle', key, '{"embed": {"title": "{plyer} {message}", "color": "Red"}}'));
    expect(c).toEqual([`warning:placeholder.unknown@discordChatStyle.${key}`, `warning:embed.colorInvalid@discordChatStyle.${key}`]);
  });
  it('warns on Discord limits', () => {
    const c = codes(withValue('discordChatStyle', key, JSON.stringify({ content: 'x'.repeat(2001) })));
    expect(c).toEqual([`warning:discord.limit@discordChatStyle.${key}`]);
  });
});

describe('other validation rules', () => {
  it('enum: case-insensitive logging level, exported canonical', () => {
    expect(withValue('logsConfig', 'serverLogsToDiscordLoggingLevel', 'warn')).toEqual([]);
    expect(codes(withValue('logsConfig', 'serverLogsToDiscordLoggingLevel', 'DEBUG'))).toEqual(['error:value.enum@logsConfig.serverLogsToDiscordLoggingLevel']);
    const m = createModel('common', common);
    m.values.logsConfig.serverLogsToDiscordLoggingLevel = 'warn';
    expect(exportToml(common, m)).toContain('serverLogsToDiscordLoggingLevel = "WARN"');
  });
  it('ranges are errors (the mod would clamp silently)', () => {
    expect(codes(withValue('', 'utcOffsetHours', -13))).toEqual(['error:value.range@utcOffsetHours']);
    expect(codes(withValue('', 'utcOffsetHours', 1.5))).toEqual(['error:value.notInteger@utcOffsetHours']);
    expect(withValue('', 'utcOffsetHours', 14)).toEqual([]);
    const c = importToml(client, 'maxChatHistory = 5');
    expect(codes(validateModel(client, c.model!))).toEqual(['error:value.range@maxChatHistory']);
  });
  it('link color: normalisable -> info, broken -> error, short hex -> warning', () => {
    const k = 'minecraftChatLinkColor';
    expect(codes(withValue('minecraftChatStyle', k, '#FF0000; blue'))).toEqual([`info:color.normalized@minecraftChatStyle.${k}`]);
    expect(codes(withValue('minecraftChatStyle', k, 'nope'))).toEqual([`error:color.invalid@minecraftChatStyle.${k}`]);
    expect(codes(withValue('minecraftChatStyle', k, '#fff'))).toEqual([`warning:color.shortHex@minecraftChatStyle.${k}`]);
  });
  it('command log list is normalised like the mod (trim, lowercase, no blanks, no duplicates)', () => {
    const def = param('logsConfig.commandLogIgnoredCommands');
    expect(effectiveValue(def, [' MSG ', '', 'tell', 'msg'])).toEqual(['msg', 'tell']);
  });
  it('serverLogs enabled without a logs channel warns', () => {
    expect(codes(withValue('logsConfig', 'serverLogsToDiscordEnabled', true))).toEqual(['warning:logs.noChannel@logsConfig.serverLogsToDiscordEnabled']);
  });
  it('empty string for a parameter with a non-empty default exports the default', () => {
    const m = createModel('common', common);
    m.values.webhookModeConfig.webhookServerName = '';
    expect(exportToml(common, m)).toContain('webhookServerName = "Minecraft Server"');
  });
});

describe('writer edge cases', () => {
  it('escapes quotes, backslashes and triple quotes in JSON templates and round-trips them', () => {
    const tpl = '{\n  "content": "say \\"hi\\" \\\\ \\n"""x"\n}\n';
    const m = createModel('common', common);
    m.values.discordChatStyle.discordPlayerMessageStyle = tpl;
    const out = exportToml(common, m);
    const back = importToml(common, out);
    expect(back.issues).toEqual([]);
    expect(back.model!.values.discordChatStyle.discordPlayerMessageStyle).toBe(tpl);
  });
  it('escapes single-line strings and round-trips them', () => {
    const m = createModel('common', common);
    m.values.logsConfig.serverLogsPattern = 'a "b" \\ c\t%n';
    m.values.logsConfig.commandLogIgnoredCommands = ['a"b', 'c'];
    const back = importToml(common, exportToml(common, m));
    expect(back.model!.values.logsConfig.serverLogsPattern).toBe('a "b" \\ c\t%n');
    expect(back.model!.values.logsConfig.commandLogIgnoredCommands).toEqual(['a"b', 'c']);
  });
  it('options: no comments / omit defaults / CRLF', () => {
    const m = createModel('common', common);
    m.values[''].utcOffsetHours = 3;
    const compact = exportToml(common, m, { comments: false, omitDefaults: true });
    expect(compact).not.toContain('#');
    expect(compact).toContain('utcOffsetHours = 3');
    expect(compact).not.toContain('mentionBots');
    expect(importToml(common, compact).issues).toEqual([]);
    expect(exportToml(common, m, { eol: 'crlf' })).toContain('\r\n');
  });
});
