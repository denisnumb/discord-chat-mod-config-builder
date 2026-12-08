// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '../src/App';
import { pick } from './helpers';
import { commandLogDecision, formatDate, formatLogEvent, levelPasses, previewServerLogs, type LogEvent } from '../src/preview/logs';
import { useStore } from '../src/store';

Element.prototype.scrollIntoView = () => {};

const ev = (over: Partial<LogEvent> = {}): LogEvent => ({
  time: new Date('2026-03-05T12:34:56.789Z'), thread: 'Server thread', level: 'INFO',
  logger: 'net.minecraft.server.MinecraftServer', message: 'hello', ...over,
});

describe('log4j pattern subset', () => {
  it('default pattern of the mod', () => {
    expect(formatLogEvent('[%d{HH:mm:ss}] [%t/%level] (%logger{1}) %msg%n', ev(), 0).text)
      .toBe('[12:34:56] [Server thread/INFO] (MinecraftServer) hello\n');
  });
  it('time zone shift and other date tokens', () => {
    expect(formatDate(ev().time, 'yyyy-MM-dd HH:mm:ss,SSS', 300)).toBe('2026-03-05 17:34:56,789');
    expect(formatDate(ev().time, "dd MMM yy 'at' hh:mm a", 0)).toBe('05 Mar 26 at 12:34 PM');
    expect(formatDate(ev().time, 'ISO8601', 0)).toBe('2026-03-05 12:34:56,789');
  });
  it('width modifiers', () => {
    expect(formatLogEvent('[%-5level]', ev(), 0).text).toBe('[INFO ]');
    expect(formatLogEvent('[%7level]', ev(), 0).text).toBe('[   INFO]');
    expect(formatLogEvent('%.3msg', ev(), 0).text).toBe('llo');
    expect(formatLogEvent('%.-3msg', ev(), 0).text).toBe('hel');
    expect(formatLogEvent('%logger{2}', ev(), 0).text).toBe('server.MinecraftServer');
  });
  it('reports unsupported specifiers', () => {
    const r = formatLogEvent('%C %msg', ev(), 0);
    expect(r.unsupported).toEqual(['%C']);
    expect(r.text).toBe('? hello');
  });
  it('level filter', () => {
    expect(levelPasses('INFO', 'WARN')).toBe(true);
    expect(levelPasses('WARN', 'INFO')).toBe(false);
    expect(levelPasses('ERROR', 'WARN')).toBe(false);
    expect(levelPasses('INFO', 'DEBUG')).toBe(false);
  });
  it('wraps entries like ServerLogsRetranslator and caps at 2000', () => {
    const r = previewServerLogs('%msg%n', 'INFO', [ev(), ev({ message: 'two' })], 0);
    expect(r.message).toBe('```cmd\nhello\n\ntwo\n\n\n```');
    expect(r.endsWithNewline).toBe(true);
    const big = previewServerLogs('%msg', 'INFO', [ev({ message: 'x'.repeat(3000) })], 0);
    expect(big.truncated).toBe(true);
    expect(big.message.endsWith('. . .\n```')).toBe(true);
  });
});

describe('command log decision', () => {
  const base = { enabled: true, minLevel: 2, ignored: ['msg', ' Me '], playerLevel: 2, command: '/gamemode creative' };
  it('logs a normal command', () => {
    expect(commandLogDecision(base)).toMatchObject({ logged: true, display: '/gamemode creative', root: 'gamemode' });
  });
  it('explains why not', () => {
    expect(commandLogDecision({ ...base, enabled: false }).reason).toBe('disabled');
    expect(commandLogDecision({ ...base, isPlayer: false }).reason).toBe('console');
    expect(commandLogDecision({ ...base, playerLevel: 1 }).reason).toBe('level');
    expect(commandLogDecision({ ...base, command: '/MSG Alex hi' }).reason).toBe('ignored');
    expect(commandLogDecision({ ...base, command: '/me waves' }).reason).toBe('ignored');
    expect(commandLogDecision({ ...base, command: '/' }).reason).toBe('empty');
  });
  it('clamps the configured level to 0..4', () => {
    expect(commandLogDecision({ ...base, minLevel: 9, playerLevel: 4 }).logged).toBe(true);
    expect(commandLogDecision({ ...base, minLevel: 9, playerLevel: 3 }).logged).toBe(false);
    expect(commandLogDecision({ ...base, minLevel: -3, playerLevel: 0 }).logged).toBe(true);
  });
});

describe('extra previews in the UI', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', async (url: string) =>
      new Response(readFileSync(join(process.cwd(), 'public/locales', `${/locales\/([^/]+)\.json/.exec(String(url))?.[1] ?? 'en_us'}.json`), 'utf8')));
    useStore.getState().resetFile('common');
    useStore.setState({ mode: 'full', file: 'common', section: 'general', report: null, lang: 'en' });
    useStore.getState().setAllStylesOpen(true);
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  const fieldOf = (key: string) => screen.getByText(key, { selector: 'code' }).closest('.field') as HTMLElement;

  it('utc offset shows the shifted clock', async () => {
    useStore.getState().setValue('common', '', 'utcOffsetHours', 5);
    render(<App />);
    expect(await within(fieldOf('utcOffsetHours')).findByText(/with offset \+5/)).toBeTruthy();
  });
  it('locale and presence previews', async () => {
    render(<App />);
    expect(await within(fieldOf('modLocale')).findByText(/joined the game/)).toBeTruthy();
    expect(await within(fieldOf('enableBotPresenceStatus')).findByText('Online [5/20]')).toBeTruthy();
  });
  it('logs: pattern preview and command log simulator', async () => {
    useStore.setState({ section: 'logs' });
    render(<App />);
    const f = fieldOf('serverLogsPattern');
    expect(await within(f).findByText(/MinecraftServer\) Done/)).toBeTruthy();
    const c = fieldOf('commandLogIgnoredCommands');
    expect(await within(c).findByText(/commandLogEnabled is false/)).toBeTruthy();
    useStore.getState().setValue('common', 'logsConfig', 'commandLogEnabled', true);
    expect(await within(c).findByText('Logged to the command log channel.')).toBeTruthy();
    await pick(userEvent.setup(), within(c).getByLabelText('Player permission level'), '1 — moderators');
    await waitFor(() => expect(c.textContent).toMatch(/below commandLogMinPermissionLevel \(2\)/));
  });
  it('webhook: server name replaces discord with DC', async () => {
    useStore.setState({ section: 'webhook' });
    useStore.getState().setValue('common', 'webhookModeConfig', 'webhookServerName', 'My Discord');
    render(<App />);
    const f = fieldOf('webhookServerName');
    expect((await within(f).findAllByText('My DC')).length).toBeGreaterThan(0);
  });
});
