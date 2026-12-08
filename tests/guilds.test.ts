import { describe, expect, it } from 'vitest';
import {
  canRun, channelModeOf, createModel, evaluate, exportToml, getSchema, importToml, resolveChannel, validateModel,
} from '../src/core';
import type { Issue, PermissionsInput } from '../src/core';

const common = getSchema('common');
const codes = (issues: Issue[]) => issues.map((i) => `${i.severity}:${i.code}@${i.path}`);

describe('canRun (SlashCommandPermissions.canRun)', () => {
  it('precedence: deny[cmd] > allow[cmd] > deny[*] > allow[*]', () => {
    expect(canRun({ allow: ['ban'], deny: ['ban'] }, 'ban').state).toBe('deny');
    expect(canRun({ allow: ['*'], deny: ['ban'] }, 'ban')).toEqual({ state: 'deny', reason: 'deny-command' });
    expect(canRun({ allow: ['ban'], deny: ['*'] }, 'ban')).toEqual({ state: 'allow', reason: 'allow-command' });
    expect(canRun({ allow: ['*'], deny: ['*'] }, 'kick')).toEqual({ state: 'deny', reason: 'deny-all' });
    expect(canRun({ allow: ['*'], deny: [] }, 'kick')).toEqual({ state: 'allow', reason: 'allow-all' });
    expect(canRun({ allow: [], deny: [] }, 'kick').state).toBe('not-set');
  });
  it('matching is case-sensitive', () => {
    expect(canRun({ allow: ['Ban'], deny: [] }, 'ban').state).toBe('not-set');
  });
});

describe('evaluate (getEffectivePermissions + hasCommandPermission)', () => {
  const base = (over: Partial<PermissionsInput>): PermissionsInput => ({ roles: [], guildId: '111', ...over });

  it('no section at all: /cmd is denied for everyone', () => {
    const ev = evaluate(base({ roles: [{ name: 'Mod', allow: ['*'], deny: [] }] }), [], 'list');
    expect(ev.allowed).toBe(false);
    expect(ev.undecided).toBe(true);
    expect(ev.steps).toEqual([]);
  });

  it('first role with an opinion wins, @everyone is the lowest priority', () => {
    const input = base({
      roles: [
        { name: 'Admin', allow: ['*'], deny: ['stop'] },
        { name: 'Mod', allow: ['kick'], deny: [] },
        { name: '@everyone', allow: ['list'], deny: ['kick'] },
      ],
    });
    expect(evaluate(input, ['Admin', 'Mod'], 'stop').allowed).toBe(false);
    expect(evaluate(input, ['Admin', 'Mod'], 'ban').allowed).toBe(true);
    expect(evaluate(input, ['Mod'], 'kick').allowed).toBe(true); // Mod outranks @everyone's deny
    expect(evaluate(input, ['Mod'], 'list').allowed).toBe(true); // falls through to @everyone
    expect(evaluate(input, ['Mod'], 'ban').allowed).toBe(false);
    expect(evaluate(input, [], 'list').allowed).toBe(true); // @everyone applies to members without configured roles
    const ev = evaluate(input, ['Admin'], 'ban');
    expect(ev.steps.map((s) => s.considered)).toEqual([true, false]); // decided by Admin, @everyone not reached
    expect(ev.steps[1].source).toEqual({ kind: 'everyone' });
  });

  it('"@everyone" in any case and a section named like the guild id are the same; the first one wins', () => {
    const input = base({ roles: [{ name: '@Everyone', allow: ['list'], deny: [] }, { name: '111', allow: ['*'], deny: [] }] });
    expect(evaluate(input, [], 'list').allowed).toBe(true);
    expect(evaluate(input, [], 'ban').allowed).toBe(false);
  });

  it('former top-role: deny "*" stops lower roles from being consulted', () => {
    const input = base({ roles: [{ name: 'Mod', allow: ['kick'], deny: ['*'] }, { name: 'Helper', allow: ['ban'], deny: [] }] });
    expect(evaluate(input, ['Mod', 'Helper'], 'ban').allowed).toBe(false);
    expect(evaluate(input, ['Mod', 'Helper'], 'kick').allowed).toBe(true);
  });

  it('ignores member roles that are not configured; an empty guild id still allows "@everyone"', () => {
    const input = base({ guildId: '', roles: [{ name: '@everyone', allow: ['list'], deny: [] }] });
    expect(evaluate(input, ['Ghost'], 'list').allowed).toBe(true);
  });
});

describe('channels', () => {
  it('interprets override values like the mod', () => {
    expect(channelModeOf(undefined)).toBe('main');
    expect(channelModeOf('')).toBe('main');
    expect(channelModeOf('-1')).toBe('disabled');
    expect(channelModeOf('123')).toBe('custom');
    expect(resolveChannel('', '999', 'deathsChannelId')).toEqual({ mode: 'main', id: '999' });
    expect(resolveChannel('-1', '999', 'deathsChannelId')).toEqual({ mode: 'disabled', id: null });
    expect(resolveChannel('555', '999', 'deathsChannelId')).toEqual({ mode: 'custom', id: '555' });
    expect(resolveChannel('', '', 'deathsChannelId').id).toBeNull();
  });
  it('"-1" for the pinned status message is ignored by the mod', () => {
    expect(resolveChannel('-1', '999', 'pinnedStatusMessageChannelId')).toEqual({ mode: 'main', id: '999' });
  });
});

describe('guild validation additions', () => {
  const build = (mutate: (g: ReturnType<typeof createModel>['guilds'][number]) => void) => {
    const m = createModel('common', common);
    m.values[''].discordBotToken = 'x';
    m.guilds[0].params.guildId = '111111111111111111';
    m.guilds[0].params.defaultChannelId = '222222222222222222';
    mutate(m.guilds[0]);
    return validateModel(common, m);
  };

  it('a clean guild has no issues', () => {
    expect(build(() => {})).toEqual([]);
  });
  it('warns about command names that can never match', () => {
    const c = codes(build((g) => { g.slash.roles = [{ name: 'Mod', allow: ['/ban', 'Kick', 'tp @a', 'list'], deny: [] }]; }));
    expect(c).toEqual(['warning:permissions.badCommand@guilds[0].slashCommandPermissions.roles[0].allow']);
  });
  it('warns about a second @everyone section (guild id + "@everyone")', () => {
    const c = codes(build((g) => {
      g.slash.roles = [{ name: '@everyone', allow: ['list'], deny: [] }, { name: '111111111111111111', allow: ['*'], deny: [] }];
    }));
    expect(c).toEqual(['warning:role.everyoneDuplicate@guilds[0].slashCommandPermissions.roles[1].name']);
  });
  it('warns about "-1" for the pinned status channel', () => {
    const c = codes(build((g) => { g.overrides.pinnedStatusMessageChannelId = '-1'; }));
    expect(c).toEqual(['warning:overrides.pinnedDisabled@guilds[0].channelOverrides.pinnedStatusMessageChannelId']);
  });
  it('channel ids: -1 is fine, garbage is a warning', () => {
    expect(build((g) => { g.overrides.deathsChannelId = '-1'; })).toEqual([]);
    expect(codes(build((g) => { g.overrides.deathsChannelId = 'general'; }))).toEqual(['warning:snowflake.format@guilds[0].channelOverrides.deathsChannelId']);
  });
});

describe('a realistic multi-guild config round-trips', () => {
  const text = `
discordBotToken = "abc"
[[guilds]]
guildId = "111111111111111111"
defaultChannelId = "222222222222222222"
serverLogsChannelId = "333333333333333333"
enablePinnedStatusMessage = false
[guilds.slashCommandPermissions.Admin]
allow = ["*"]
deny = ["stop"]
[guilds.slashCommandPermissions."Moderator Team"]
allow = ["kick", "ban"]
deny = []
[guilds.slashCommandPermissions.111111111111111111]
allow = ["list"]
deny = []
[guilds.channelOverrides]
duplicateMessages = true
deathsChannelId = "444444444444444444"
advancementsChannelId = "-1"
commandLogChannelId = "555555555555555555"

[[guilds]]
guildId = "666666666666666666"
defaultChannelId = "777777777777777777"
enableSlashCommands = false
`;
  it('imports, exports and re-imports to an identical model', () => {
    const a = importToml(common, text);
    expect(a.issues).toEqual([]);
    expect(a.model!.guilds).toHaveLength(2);
    const out = exportToml(common, a.model!);
    const b = importToml(common, out);
    expect(b.issues).toEqual([]);
    const strip = (m: typeof a.model) => JSON.stringify(m!.guilds.map(({ uid: _u, ...g }) => g));
    // missing overrides/permissions are filled with defaults on export, so compare effective output instead
    expect(exportToml(common, b.model!)).toBe(out);
    expect(strip(b.model)).toContain('Moderator Team');
    expect(out).toContain('[guilds.slashCommandPermissions."Moderator Team"]');
    expect(out.match(/^\[\[guilds\]\]$/gm)).toHaveLength(2);
    expect(codes(validateModel(common, b.model!))).toEqual(['warning:logs.channelButDisabled@guilds[0].serverLogsChannelId']);
  });
});

describe('migration of mode/allow/deny (configs of mod <= 2.8.0)', () => {
  const roles = (text: string) => {
    const r = importToml(common, text);
    return { r, roles: r.model!.guilds[0].slash.roles, codes: codes(r.issues) };
  };
  it('merge: top-level allow/deny become an "@everyone" section that now applies to everyone', () => {
    const { roles: rs, codes: c } = roles(`[[guilds]]
guildId = "111"
[guilds.slashCommandPermissions]
mode = "merge"
allow = ["list"]
deny = ["stop"]
[guilds.slashCommandPermissions.Mod]
allow = ["kick"]
`);
    expect(rs).toEqual([{ name: 'Mod', allow: ['kick'], deny: [] }, { name: '@everyone', allow: ['list'], deny: ['stop'] }]);
    expect(c).toEqual([
      'warning:permissions.legacyToEveryoneAll@guilds[0].slashCommandPermissions',
      'info:permissions.legacyRemoved@guilds[0].slashCommandPermissions',
    ]);
  });
  it('top-role: existing @everyone keeps the defaults out, "*" goes to deny of roles without "*"', () => {
    const { roles: rs, codes: c, r } = roles(`[[guilds]]
guildId = "111111111111111111"
[guilds.slashCommandPermissions]
mode = "Top-Role"
allow = ["list"]
[guilds.slashCommandPermissions.Admin]
allow = ["*"]
[guilds.slashCommandPermissions."Moderator Team"]
allow = ["kick"]
[guilds.slashCommandPermissions.111111111111111111]
allow = ["list"]
`);
    expect(rs.map((x) => [x.name, x.deny])).toEqual([['Admin', []], ['Moderator Team', ['*']], ['111111111111111111', []]]);
    expect(c).toEqual([
      'info:permissions.legacyDropped@guilds[0].slashCommandPermissions',
      'info:permissions.legacyTopRole@guilds[0].slashCommandPermissions',
      'info:permissions.legacyRemoved@guilds[0].slashCommandPermissions',
    ]);
    expect(r.issues[1].params).toEqual({ roles: 'Moderator Team' });
    expect(exportToml(common, r.model!)).not.toMatch(/^\s*mode\s*=/m);
  });
  it('other keys outside role sections are reported and dropped', () => {
    const { codes: c } = roles(`[[guilds]]
[guilds.slashCommandPermissions]
foo = 1
`);
    expect(c).toEqual(['warning:permissions.notInRole@guilds[0].slashCommandPermissions.foo']);
  });
});
