import { describe, expect, it } from 'vitest';
import { exportToml, getSchema, importToml, validateModel } from '../src/core';
import { buildEnv } from '../src/preview/env';
import { renderDiscord, waypointPreview } from '../src/preview/engine';

const schema = getSchema('common');
const config = `[accountLinking]
enabled = true
[[guilds]]
[guilds.modChannels]
# Use the quest mod's default.
"questmod:events" = ""
"questmod:log" = 987654321012345678
[guilds.accountLinking]
nicknameSync = true
[guilds.accountLinking.roleSyncMapping]
"VIP.Team" = "vip"
[[guilds]]
modChannels = { "questmod:events" = "-1" }
[guilds.accountLinking]
linkedRole = "Verified"
roleSyncMapping = { "Another VIP" = "vip" }
`;
describe('2.9.0 configuration', () => {
  it('retains exact IDs, mod comments and guild scopes in full and compact exports', () => {
    const { model, issues } = importToml(schema, config);
    expect(issues).toEqual([]);
    const [a,b] = model!.guilds;
    expect(a.modChannels[1].value).toBe('987654321012345678');
    expect(b.modChannels[0].value).toBe('-1');
    expect(a.modChannels[0].comment).toEqual(["# Use the quest mod's default."]);
    expect(validateModel(schema, model!).filter(i => i.severity === 'error')).toEqual([]);
    for (const omitDefaults of [false, true]) {
      const again = importToml(schema, exportToml(schema, model!, { omitDefaults }));
      expect(again.issues).toEqual([]);
      expect(again.model!.guilds.map(g => [g.modChannels,g.roleSyncMapping])).toEqual(model!.guilds.map(g => [g.modChannels,g.roleSyncMapping]));
    }
    a.roleSyncMapping.push({ key: 'Second', value: 'VIP' });
    expect(validateModel(schema,model!).some(i => i.code === 'map.group')).toBe(true);
  });
  it('uses point coordinates, dimension and provider to decide whether to link', () => {
    const env = buildEnv(importToml(schema, config).model!, key => key);
    const settings: Record<string,string> = { formatXaeroWaypoints:'true', discordXaeroWaypointStyle:'{waypoint} ({x}, {y}, {z})', webMapLinkTemplate:'https://map.test/{world}/{y}' };
    const get = (key: string) => settings[key];
    const point = waypointPreview(get, env, 'Dynmap', 10, null, 12, 'Nether');
    expect(point).toMatchObject({ text:'Home (10, ~, 12)', url:'https://map.test/DIM-1/64' });
    expect(waypointPreview(get, env, 'squaremap', null).url).toBe('');
    settings.formatXaeroWaypoints = 'false';
    expect(waypointPreview(get, env).text).toMatch(/^xaero-waypoint:/);
  });
});

it('deactivates the sample affixes for provider none and strips permission formatting in Discord', () => {
  const model = importToml(schema, config).model!;
  const env = buildEnv(model, k => k);
  const get = () => '{"content":"{prefix}{player}{suffix}"}';
  expect(renderDiscord('discordPlayerMessageStyle', get, env)).toMatchObject({ render:{ body:{ content:'[VIP] Steve' } } });
  model.values[''].permissionsProvider = 'none';
  expect(renderDiscord('discordPlayerMessageStyle', get, buildEnv(model, k => k))).toMatchObject({ render:{ body:{ content:'Steve' } } });
});

it('renders both waypoint settings as the same player message in the current delivery mode', () => {
  const model = importToml(schema, config).model!;
  const settings: Record<string, string> = {
    discordXaeroWaypointStyle: '**{waypoint}** [{dimension}]',
    webMapLinkTemplate: 'https://map.test/{world}/{x}',
    discordPlayerMessageStyle: '{"content":"<{player}> {message}"}',
    discordPlayerMessageWebhookStyle: '{"content":"{message}"}',
  };
  const get = (key: string) => settings[key] ?? '';
  const env = buildEnv(model, (key) => key);
  for (const enabled of [false, true]) {
    const currentEnv = { ...env, webhook: { ...env.webhook, enabled } };
    const waypoint = renderDiscord('discordXaeroWaypointStyle', get, currentEnv);
    const link = '[**Home** [Overworld]](<https://map.test/world/128>)';
    expect(waypoint).toMatchObject({
      kind: 'json',
      render: { body: { content: enabled ? link : '<Steve> ' + link } },
    });
    expect(renderDiscord('webMapLinkTemplate', get, currentEnv)).toEqual(waypoint);
  }
});
