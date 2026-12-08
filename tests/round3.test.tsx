// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '../src/App';
import { pick } from './helpers';
import { useStore } from '../src/store';

Element.prototype.scrollIntoView = () => {};
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };
const slice = (n: string) => readFileSync(join(process.cwd(), 'public/locales', `${n}.json`), 'utf8');

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', async (url: string) => new Response(slice(/locales\/([^/]+)\.json/.exec(String(url))?.[1] ?? 'en_us'), { status: 200 }));
  useStore.getState().resetFile('common');
  useStore.setState({ mode: 'full', file: 'common', section: 'general', report: null, lang: 'en', theme: 'auto', openStyles: {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const fieldOf = (key: string) => screen.getByText(key, { selector: 'code' }).closest('.field') as HTMLElement;

describe('round 3', () => {
  it('theme is a sun/moon button that switches from auto to an explicit theme', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Switch to dark theme/ }));
    expect(useStore.getState().theme).toBe('dark');
    await user.click(screen.getByRole('button', { name: /Switch to light theme/ }));
    expect(useStore.getState().theme).toBe('light');
  });

  it('modLocale is a fixed list with in-game names', async () => {
    render(<App />);
    await pick(userEvent.setup(), screen.getByLabelText(/modLocale/), 'Русский (Россия) — ru_ru');
    expect(screen.queryByText(/Unknown Minecraft locale/)).toBeNull();
    expect(useStore.getState().models.common.values[''].modLocale).toBe('ru_ru');
  });

  it('no reset link for a field with an empty default', () => {
    useStore.getState().setValue('common', '', 'discordBotToken', 'abc');
    render(<App />);
    expect(within(fieldOf('discordBotToken')).queryByRole('button', { name: /Reset to default/ })).toBeNull();
  });

  it('command log: no "Allow all" for ignored commands, permission level by role', async () => {
    useStore.setState({ section: 'logs' });
    render(<App />);
    expect(within(fieldOf('commandLogIgnoredCommands')).queryByRole('button', { name: 'Allow all' })).toBeNull();
    await pick(userEvent.setup(), screen.getByLabelText(/commandLogMinPermissionLevel/), '3 — admins');
    expect(useStore.getState().models.common.values.logsConfig?.commandLogMinPermissionLevel).toBe(3);
  });

  it('Discord styles are collapsed until opened', async () => {
    const user = userEvent.setup();
    useStore.setState({ section: 'discord' });
    render(<App />);
    const f = fieldOf('discordSayCommandStyle');
    // collapsed: preview stays, the editor is hidden
    expect(f.querySelector('.preview')).not.toBeNull();
    expect(f.querySelector('textarea')).toBeNull();
    await user.click(within(f).getByRole('button', { name: 'Edit' }));
    expect(f.querySelector('textarea')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(fieldOf('discordSayCommandStyle').querySelector('textarea')).toBeNull();
  });

  it('export: warnings are listed and saving with them asks first; no line-ending choice', async () => {
    const user = userEvent.setup();
    const create = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: () => {} }));
    render(<App />);
    await user.click(screen.getAllByRole('button', { name: /Export/ })[0]);
    const dialog = document.querySelector('dialog[open]') as HTMLElement;
    expect(within(dialog).getByText(/Unresolved warnings: 3/)).toBeTruthy();
    expect(within(dialog).queryByText(/Line endings/i)).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: /Download/, hidden: true }));
    // a styled confirmation instead of window.confirm
    const ask = await screen.findByRole('alertdialog', { hidden: true });
    await user.click(within(ask).getByRole('button', { name: 'Cancel', hidden: true }));
    expect(create).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: /Download/, hidden: true }));
    await user.click(within(await screen.findByRole('alertdialog', { hidden: true })).getByRole('button', { name: 'Save anyway', hidden: true }));
    expect(create).toHaveBeenCalled();
  });

  it('command names are normalized: lowercase, no leading slash', async () => {
    const user = userEvent.setup();
    useStore.setState({ section: 'logs' });
    render(<App />);
    const input = screen.getByLabelText(/commandLogIgnoredCommands/);
    await user.type(input, '/MSG{Enter}');
    expect(useStore.getState().models.common.values.logsConfig?.commandLogIgnoredCommands).toEqual(['msg']);
  });

  it('a parameter mentioned in a description links to it', async () => {
    const user = userEvent.setup();
    useStore.setState({ section: 'logs' });
    render(<App />);
    const link = within(fieldOf('commandLogEnabled')).getAllByRole('button', { name: 'commandLogMinPermissionLevel' })[0];
    await user.click(link);
    expect(useStore.getState().focusPath === null || useStore.getState().focusPath === 'logsConfig.commandLogMinPermissionLevel').toBe(true);
    expect(useStore.getState().section).toBe('logs');
  });

  it('an added @everyone goes last and new roles are inserted above it', async () => {
    const user = userEvent.setup();
    useStore.setState({ section: 'guilds' });
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Slash command permissions/ }));
    await user.click(screen.getByRole('button', { name: /Add @everyone/ }));
    await user.click(screen.getByRole('button', { name: /Add role/ }));
    expect(useStore.getState().models.common.guilds[0].slash.roles.map((r) => r.name)).toEqual(['', '@everyone']);
  });

  it('number inputs accept only digits and a leading minus where negatives are allowed', async () => {
    const user = userEvent.setup();
    useStore.setState({ section: 'proxy' });
    render(<App />);
    const input = screen.getByLabelText(/proxyPort/) as HTMLInputElement;
    await user.clear(input);
    await user.type(input, '-1a2b');
    expect(input.value).toBe('12');
  });

  it('jumping to a parameter can be undone with the browser Back button', async () => {
    const user = userEvent.setup();
    useStore.setState({ section: 'logs' });
    render(<App />);
    await user.click(screen.getAllByRole('button', { name: /^discordBotToken/ })[0]);
    expect(useStore.getState().section).toBe('general');
    await act(async () => { window.dispatchEvent(new PopStateEvent('popstate', { state: { dcm: { mode: 'full', file: 'common', section: 'logs', y: 0 } } })); });
    expect(useStore.getState().section).toBe('logs');
  });
});

describe('preview data messages', () => {
  it('are multi-line boxes that never keep a line break', async () => {
    useStore.setState({ mode: 'full', file: 'common', section: 'general' });
    render(<App />);
    const box = screen.getByLabelText('Chat message') as HTMLTextAreaElement;
    expect(box.tagName).toBe('TEXTAREA');
    fireEvent.change(box, { target: { value: 'line one\nline two\r\nthree' } });
    expect(useStore.getState().sample.message).toBe('line one line two three');
    const enter = fireEvent.keyDown(box, { key: 'Enter' });
    expect(enter).toBe(false);
  });
});

describe('logs groups and jump highlight', () => {
  it('logs parameters are grouped by feature', () => {
    useStore.setState({ mode: 'full', file: 'common', section: 'logs' });
    render(<App />);
    const box = (name: string) => screen.getByRole('region', { name });
    expect(within(box('Server logs')).getByLabelText(/serverLogsPattern/)).toBeTruthy();
    expect(within(box('Command log')).getByLabelText(/commandLogIgnoredCommands/)).toBeTruthy();
    expect(within(box('Discord errors')).getByLabelText(/discordErrorsChatPlayerSelector/)).toBeTruthy();
    // logDiscordMessages stays on its own
    expect(screen.getByLabelText(/logDiscordMessages/).closest('.param-group')).toBeNull();
  });

  it('the field reached by a jump blinks', async () => {
    const user = userEvent.setup();
    useStore.setState({ mode: 'full', file: 'common', section: 'logs' });
    render(<App />);
    const link = within(fieldOf('commandLogEnabled')).getAllByRole('button', { name: 'commandLogMinPermissionLevel' })[0];
    await user.click(link);
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(document.getElementById('field-logsConfig_commandLogMinPermissionLevel-box')?.classList.contains('is-flash')).toBe(true);
  });
});
