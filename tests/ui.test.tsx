// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '../src/App';
import { pick } from './helpers';
import { useStore } from '../src/store';

const fixture = (f: string) => readFileSync(join(process.cwd(), 'fixtures', `discord_chat_mod-${f}.toml`), 'utf8');

// jsdom has no modal <dialog> support
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };

Element.prototype.scrollIntoView = () => {};

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetFile('common');
  useStore.getState().resetFile('client');
  useStore.setState({ mode: 'full', file: 'common', section: 'general', report: null, lang: 'en', theme: 'auto' });
  useStore.getState().setAllStylesOpen(true);
});
afterEach(cleanup);

const model = () => useStore.getState().models.common;

describe('App', () => {
  it('renders every section of both files without crashing', () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Sections' });
    for (const btn of within(nav).getAllByRole('button')) {
      fireEvent.click(btn);
      expect(screen.getByRole('heading', { level: 2, name: btn.textContent!.replace(/\d+$/, '') })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('tab', { name: /Client config/ }));
    expect(screen.getByText('maxChatHistory')).toBeTruthy();
  });

  it('UTC offset is picked from a list; the default means "not set"', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pick(user, screen.getByLabelText(/utcOffsetHours/), /^UTC−5 ·/);
    expect(model().values[''].utcOffsetHours).toBe(-5);
    await pick(user, screen.getByLabelText(/utcOffsetHours/), /^UTC\+0 ·/);
    expect(model().values[''].utcOffsetHours).toBeUndefined();
  });

  it('numbers out of range are clamped to the nearest allowed value', async () => {
    const user = userEvent.setup();
    useStore.setState({ section: 'proxy' });
    render(<App />);
    const input = screen.getByLabelText(/proxyPort/) as HTMLInputElement;
    await user.clear(input);
    await user.type(input, '70000');
    expect(model().values.discordProxyConfig?.proxyPort).toBe(65535);
    await user.tab();
    expect(input.value).toBe('65535');
    expect(screen.queryAllByText(/out of range/)).toHaveLength(0);
  });

  it('a number below the minimum can be typed digit by digit (5..300: "1" then "15")', async () => {
    const user = userEvent.setup();
    useStore.setState({ file: 'client', section: 'client' });
    render(<App />);
    const input = screen.getByLabelText(/imageLoadTimeout/) as HTMLInputElement;
    const stored = () => useStore.getState().models.client.values['']?.imageLoadTimeout;
    await user.clear(input);
    await user.type(input, '1');
    expect(input.value).toBe('1'); // not jumped to 5
    expect(input.getAttribute('aria-invalid')).toBe('true');
    await user.type(input, '5');
    expect(input.value).toBe('15');
    expect(stored() ?? 15).toBe(15); // 15 may be the default (then stored as "not set")
    await user.type(input, '0');
    expect(stored()).toBe(150);
    expect(input.getAttribute('aria-invalid')).toBe('false');
    // left below the minimum: clamped on blur
    await user.clear(input);
    await user.type(input, '2');
    await user.tab();
    expect(input.value).toBe('5');
    expect(stored()).toBe(5);
  });

  it('switching language translates the interface and parameter descriptions', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pick(user, screen.getByRole('button', { name: 'Language' }), 'Русский');
    expect(screen.getByRole('heading', { level: 2, name: 'Основное' })).toBeTruthy();
    expect(screen.getByText(/Смещение текущего времени относительно UTC/)).toBeTruthy();
  });

  it('toggles a boolean and treats going back to the default as "not set"', async () => {
    const user = userEvent.setup();
    render(<App />);
    const sw = screen.getByRole('switch', { name: /mentionBots/ });
    await user.click(sw);
    expect(model().values[''].mentionBots).toBe(false);
    await user.click(sw);
    expect(model().values[''].mentionBots).toBeUndefined();
  });

  it('tag input adds on Enter and comma-paste, removes on ×, dedupes', async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^Logs/ }));
    const tags = screen.getByLabelText(/commandLogIgnoredCommands/);
    await user.type(tags, 'msg{Enter}tell,w,msg{Enter}');
    expect(model().values.logsConfig.commandLogIgnoredCommands).toEqual(['msg', 'tell', 'w']);
    await user.click(screen.getByRole('button', { name: 'Remove tell' }));
    expect(model().values.logsConfig.commandLogIgnoredCommands).toEqual(['msg', 'w']);
  });

  it('the issues panel navigates to the offending field in another section', async () => {
    const user = userEvent.setup();
    useStore.getState().setValue('common', 'discordProxyConfig', 'proxyPort', 70000);
    render(<App />);
    const link = screen.getAllByRole('button', { name: /discordProxyConfig\.proxyPort/ })[0];
    await user.click(link);
    expect(screen.getByRole('heading', { level: 2, name: 'Proxy' })).toBeTruthy();
  });

  it('import dialog: pasted config is applied, unknown keys are reported', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getAllByRole('button', { name: /Import/ })[0]);
    const area = document.querySelector('dialog textarea') as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: fixture('client').replace('maxChatHistory = 500', 'maxChatHistory = 700\nbogus = 1') } });
    await user.click(within(document.querySelector('dialog[open]') as HTMLElement).getByRole('button', { name: 'Import', hidden: true }));
    expect(useStore.getState().file).toBe('client');
    expect(useStore.getState().models.client.values[''].maxChatHistory).toBe(700);
    expect(screen.getByText(/Unknown keys that were dropped/)).toBeTruthy();
  });

  it('export dialog shows the file and is blocked while there are errors', async () => {
    const user = userEvent.setup();
    render(<App />);
    useStore.getState().setValue('common', '', 'utcOffsetHours', 50);
    await user.click(screen.getByRole('button', { name: /Export/ }));
    const preview = document.querySelector('dialog textarea.export-preview') as HTMLTextAreaElement;
    expect(preview.value).toContain('utcOffsetHours = 50');
    expect((screen.getByRole('button', { name: 'Download', hidden: true }) as HTMLButtonElement).disabled).toBe(true);
    useStore.getState().setValue('common', '', 'utcOffsetHours', 3);
    expect(await screen.findByRole('button', { name: 'Download', hidden: true })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Download', hidden: true }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('guilds: add, fill, duplicate id is flagged', async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^Discord servers/ }));
    await user.click(screen.getByRole('button', { name: /Add server/ }));
    const ids = screen.getAllByLabelText(/guildId/);
    expect(ids).toHaveLength(2);
    await user.type(ids[0], '123456789012345678');
    await user.type(ids[1], '123456789012345678');
    expect(screen.getAllByText(/already used above/).length).toBeGreaterThan(0);
  });
});

describe('Guild editor', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^Discord servers/ }));
    return user;
  };

  it('channel modes: main -> disabled -> custom id, written to the model', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(screen.getByRole('button', { name: 'Channels' }));
    const group = screen.getByRole('radiogroup', { name: 'Player deaths' });
    await user.click(within(group).getByLabelText('Disabled'));
    expect(model().guilds[0].overrides.deathsChannelId).toBe('-1');
    expect(screen.getAllByText('→ not sent to Discord').length).toBe(1);
    await user.click(within(group).getByLabelText('Other channel'));
    expect(model().guilds[0].overrides.deathsChannelId).toBeUndefined();
    const input = screen.getByRole('textbox', { name: 'Player deaths' });
    await user.type(input, '123456789012345678');
    expect(model().guilds[0].overrides.deathsChannelId).toBe('123456789012345678');
    await user.click(within(group).getByLabelText('Main channel'));
    expect(model().guilds[0].overrides.deathsChannelId).toBeUndefined();
  });

  it('roles: add, name, @everyone once, no second @everyone via the UI', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(screen.getByRole('button', { name: /Slash command permissions/ }));
    const addEveryone = screen.getByRole('button', { name: /Add @everyone/ }) as HTMLButtonElement;
    expect(addEveryone.disabled).toBe(false); // no server id needed any more

    await user.click(screen.getByRole('button', { name: /Add role/ }));
    const name = screen.getByLabelText('Role name or ID');
    await user.type(name, 'Admin');
    expect(model().guilds[0].slash.roles).toEqual([{ name: 'Admin', allow: [], deny: [] }]);

    await user.click(addEveryone);
    expect(model().guilds[0].slash.roles.map((r) => r.name)).toEqual(['Admin', '@everyone']);
    expect(screen.getByText(/^@everyone \(all members/)).toBeTruthy();
    expect(addEveryone.disabled).toBe(true);

    // renaming another role into a second @everyone (guild id) is refused
    await user.type(screen.getByLabelText(/guildId/), '111111111111111111');
    const first = screen.getAllByLabelText('Role name or ID')[0];
    await user.clear(first);
    fireEvent.change(first, { target: { value: '111111111111111111' } });
    expect(model().guilds[0].slash.roles.map((r) => r.name)[0]).not.toBe('111111111111111111');
    expect(screen.getAllByText(/already is an/).length).toBeGreaterThan(0);

    // @everyone is fixed at the bottom: no arrows for it, the role above can't go below it
    expect(screen.getAllByLabelText('Role name or ID')).toHaveLength(1); // @everyone has no name input
    expect(screen.getAllByRole('button', { name: 'Move down' })).toHaveLength(1);
    expect((screen.getByRole('button', { name: 'Move down' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('simulator follows the config', async () => {
    const user = userEvent.setup();
    useStore.getState().importText(`
[[guilds]]
guildId = "111111111111111111"
[guilds.slashCommandPermissions.Admin]
allow = ["*"]
deny = ["stop"]
[guilds.slashCommandPermissions.111111111111111111]
allow = ["list"]
`);
    await open(user);
    await user.click(screen.getByRole('button', { name: /Slash command permissions/ }));
    const sim = screen.getByText('Permission simulator').closest('.sim') as HTMLElement;
    const cmd = within(sim).getByLabelText('Command');
    await user.type(cmd, 'ban');
    expect(within(sim).getByText('✗ Denied')).toBeTruthy();
    await user.click(within(sim).getByLabelText('Admin'));
    expect(within(sim).getByText('✓ Allowed')).toBeTruthy();
    await user.clear(cmd);
    await user.type(cmd, '/sto');
    expect(screen.getByRole('listbox').classList.contains('select-pop')).toBe(true);
    await user.keyboard('{ArrowDown}{Enter}');
    expect((cmd as HTMLInputElement).value).toBe('stop');
    expect(within(sim).getByText('✗ Denied')).toBeTruthy();
  });

  it('duplicate makes a copy without the server id', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.type(screen.getByLabelText(/guildId/), '111111111111111111');
    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(model().guilds).toHaveLength(2);
    expect(model().guilds[1].params.guildId).toBeUndefined();
    expect(model().guilds[0].uid).not.toBe(model().guilds[1].uid);
  });

  it('a card can be collapsed and the issues panel re-opens it', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(screen.getByRole('button', { name: /Server #1/ }));
    expect(screen.queryByLabelText(/guildId/)).toBeNull();
    await user.click(screen.getAllByRole('button', { name: /guilds\[0\]\.guildId/ })[0]);
    expect(await screen.findByLabelText(/guildId/)).toBeTruthy();
  });
});
