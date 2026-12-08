import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// minimal in-memory localStorage so the persist middleware runs
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => void mem.set(k, v),
  removeItem: (k) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
};

const { useStore } = await import('../src/store');
const fixture = (f: string) => readFileSync(new URL(`../fixtures/discord_chat_mod-${f}.toml`, import.meta.url), 'utf8');

beforeEach(() => {
  useStore.getState().resetFile('common');
  useStore.getState().resetFile('client');
  useStore.setState({ file: 'common', section: 'general', report: null });
  mem.clear();
});

describe('store', () => {
  it('setValue stores and removes values (undefined = default)', () => {
    const s = useStore.getState();
    s.setValue('common', '', 'utcOffsetHours', 5);
    expect(useStore.getState().models.common.values[''].utcOffsetHours).toBe(5);
    useStore.getState().setValue('common', '', 'utcOffsetHours', undefined);
    expect('utcOffsetHours' in useStore.getState().models.common.values['']).toBe(false);
  });

  it('guild add / edit / remove', () => {
    // a fresh common model starts with one guild, like the mod's own default file
    expect(useStore.getState().models.common.guilds).toHaveLength(1);
    useStore.getState().addGuild();
    useStore.getState().addGuild();
    const [a, b] = useStore.getState().models.common.guilds;
    expect(a.uid).not.toBe(b.uid);
    useStore.getState().setGuildParam(a.uid, 'guildId', '123456789012345678');
    expect(useStore.getState().models.common.guilds[0].params.guildId).toBe('123456789012345678');
    useStore.getState().removeGuild(a.uid);
    const uids = useStore.getState().models.common.guilds.map((g) => g.uid);
    expect(uids).toHaveLength(2);
    expect(uids).not.toContain(a.uid);
    expect(uids).toContain(b.uid);
  });

  it('import switches to the detected file and fills the model', () => {
    useStore.setState({ file: 'client' });
    const r = useStore.getState().importText(fixture('common').replace('utcOffsetHours = 0', 'utcOffsetHours = 7'));
    expect(r.file).toBe('common');
    const s = useStore.getState();
    expect(s.file).toBe('common');
    expect(s.models.common.values[''].utcOffsetHours).toBe(7);
    expect(s.models.common.guilds).toHaveLength(1);
  });

  it('import detects the client file and leaves the common model alone', () => {
    useStore.getState().setValue('common', '', 'utcOffsetHours', 3);
    useStore.getState().importText(fixture('client').replace('maxChatHistory = 500', 'maxChatHistory = 900'));
    const s = useStore.getState();
    expect(s.file).toBe('client');
    expect(s.models.client.values[''].maxChatHistory).toBe(900);
    expect(s.models.common.values[''].utcOffsetHours).toBe(3);
  });

  it('reports invalid TOML and unknown files without touching the models', () => {
    const before = useStore.getState().models;
    const bad = useStore.getState().importText('a = "unterminated');
    expect(bad.file).toBeNull();
    expect(bad.issues[0].code).toBe('toml.syntax');
    const unknown = useStore.getState().importText('foo = 1\n');
    expect(unknown.issues[0].code).toBe('import.unknownFile');
    expect(useStore.getState().models).toBe(before);
  });

  it('never persists the bot token or the proxy password', () => {
    const s = useStore.getState();
    s.setValue('common', '', 'discordBotToken', 'SECRET-TOKEN');
    s.setValue('common', 'discordProxyConfig', 'proxyPassword', 'SECRET-PASS');
    s.setValue('common', '', 'utcOffsetHours', 4);
    const saved = mem.get('dcm-config-builder')!;
    expect(saved).toBeTruthy();
    expect(saved).not.toContain('SECRET-TOKEN');
    expect(saved).not.toContain('SECRET-PASS');
    expect(saved).toContain('"utcOffsetHours":4');
    // still available in memory for export
    expect(useStore.getState().models.common.values[''].discordBotToken).toBe('SECRET-TOKEN');
  });

  it('survives garbage in persisted state', async () => {
    mem.set('dcm-config-builder', JSON.stringify({ state: { models: { common: { file: 'client' }, client: 5 }, theme: 'neon', file: 'x' }, version: 1 }));
    await useStore.persist.rehydrate();
    const s = useStore.getState();
    expect(s.theme).toBe('auto');
    expect(s.file).toBe('common');
    expect(s.models.common.file).toBe('common');
    expect(s.models.client.file).toBe('client');
  });
});
