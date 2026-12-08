// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '../src/App';
import { parseObject, pushItem, removeAt, setPath, stringify } from '../src/preview/jsonEdit';
import { useStore } from '../src/store';

Element.prototype.scrollIntoView = () => {};
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };

const slice = (n: string) => readFileSync(join(process.cwd(), 'public/locales', `${n}.json`), 'utf8');

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', async (url: string) => new Response(slice(/locales\/([^/]+)\.json/.exec(String(url))?.[1] ?? 'en_us'), { status: 200 }));
  useStore.getState().resetFile('common');
  useStore.getState().resetSample();
  useStore.setState({ mode: 'full', file: 'common', section: 'discord', report: null, lang: 'en' });
  useStore.getState().setAllStylesOpen(true);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const values = () => useStore.getState().models.common.values.discordChatStyle ?? {};
const fieldOf = (key: string) => screen.getByText(key, { selector: 'code' }).closest('.tab-group, .field') as HTMLElement;
const groupOf = (key: string) => fieldOf(key).closest('.style-group') as HTMLElement;
const tabGroup = (name: string) => screen.getByRole('region', { name });

describe('jsonEdit', () => {
  it('sets, removes and prunes nested objects but keeps embed itself', () => {
    let o = parseObject('{"embed":{"description":"x"}}');
    if (!o.ok) throw new Error();
    let obj = setPath(o.obj, ['embed', 'author', 'name'], 'Steve');
    expect(obj).toEqual({ embed: { description: 'x', author: { name: 'Steve' } } });
    obj = setPath(obj, ['embed', 'author', 'name'], '');
    expect(obj).toEqual({ embed: { description: 'x' } });
    obj = setPath(obj, ['embed', 'description'], '');
    expect(obj).toEqual({ embed: {} });
  });
  it('fields add/remove', () => {
    let obj = pushItem({ embed: {} }, ['embed', 'fields'], { name: 'a', value: 'b' });
    obj = pushItem(obj, ['embed', 'fields'], { name: 'c', value: 'd' });
    obj = removeAt(obj, ['embed', 'fields'], 0);
    expect((obj.embed as { fields: unknown[] }).fields).toEqual([{ name: 'c', value: 'd' }]);
    obj = removeAt(obj, ['embed', 'fields'], 0);
    expect(obj).toEqual({ embed: {} });
  });
  it('accepts the raw line break the mod default contains and writes 4 spaces', () => {
    const r = parseObject('{"content": "a\nb"}');
    expect(r.ok && r.obj.content).toBe('a\nb');
    expect(stringify({ a: 1 })).toBe('{\n    "a": 1\n}');
    expect(parseObject('{ nope').ok).toBe(false);
  });
});

describe('Discord style editor', () => {
  it('renders the default message with the bot as sender', async () => {
    render(<App />);
    const f = fieldOf('discordPlayerMessageStyle');
    expect((await within(f).findAllByText('APP')).length).toBe(1);
    expect(within(f).getByText(/Hello, world!/)).toBeTruthy();
  });

  it('visual edit of the embed description writes JSON and updates the preview', async () => {
    render(<App />);
    const f = groupOf('discordPlayerDeathMessageStyle');
    const desc = within(fieldOf('discordPlayerDeathMessageStyle')).getAllByLabelText(/^Description/)[0] as HTMLTextAreaElement;
    fireEvent.change(desc, { target: { value: 'custom {player} died' } });
    const stored = values().discordPlayerDeathMessageStyle as string;
    expect(JSON.parse(stored).embed.description).toBe('custom {player} died');
    expect(await within(f).findByText(/custom Steve died/)).toBeTruthy();
  });

  it('a placeholder chip inserts into the focused visual field', async () => {
    const user = userEvent.setup();
    render(<App />);
    const f = fieldOf('discordPlayerDeathMessageStyle');
    const desc = within(f).getAllByLabelText(/^Description/)[0] as HTMLTextAreaElement;
    fireEvent.change(desc, { target: { value: 'ab' } });
    desc.focus();
    desc.setSelectionRange(1, 1);
    await user.click(within(f).getByTitle('Player name'));
    expect(JSON.parse(values().discordPlayerDeathMessageStyle as string).embed.description).toBe('a{player}b');
  });

  it('invalid JSON disables the visual editor and shows the error, preview reports it', async () => {
    const user = userEvent.setup();
    render(<App />);
    const f = fieldOf('discordTellrawCommandStyle');
    await user.click(within(f).getByRole('tab', { name: 'JSON' }));
    const area = within(f).getByRole('textbox') as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: '{ nope' } });
    await user.click(within(f).getByRole('tab', { name: 'Visual' }));
    expect(within(f).getByText(/needs valid JSON/)).toBeTruthy();
    expect(await within(f).findByText(/would fail to read/)).toBeTruthy();
  });

  it('webhook mode switches the sender and flags the unused variant', async () => {
    const user = userEvent.setup();
    useStore.getState().setValue('common', 'webhookModeConfig', 'enableWebhookMode', true);
    render(<App />);
    // the group opens on the variant the mod uses now, marked "in use"
    const g = tabGroup('Player message');
    const hookTab = within(g).getByRole('tab', { name: /Webhook/ });
    expect(hookTab.getAttribute('aria-selected')).toBe('true');
    expect(within(hookTab).getByText('in use')).toBeTruthy();
    expect(within(g).getByText('discordPlayerMessageWebhookStyle', { selector: 'code' })).toBeTruthy();
    expect((await within(g).findAllByText('Steve')).length).toBeGreaterThan(0);
    expect(within(g).getAllByText('APP').length).toBe(1);
    await user.click(within(g).getByRole('tab', { name: /Regular/ }));
    expect(await within(g).findByText(/Webhook variant of this style/)).toBeTruthy();
  });

  it('string styles preview as text and death parts as a full message', async () => {
    const user = userEvent.setup();
    render(<App />);
    const f = tabGroup('Message from another Discord server');
    await user.click(within(f).getByRole('tab', { name: /Webhook: name/ }));
    expect(await within(f).findByText(/notch/i)).toBeTruthy();
    const d = groupOf('discordPlayerDeathWeaponStyle');
    expect(await within(d).findByText(/was slain by/)).toBeTruthy();
  });

  it('embed color picker writes a name or hex', async () => {
    const user = userEvent.setup();
    render(<App />);
    const f = fieldOf('discordCommandLogStyle');
    await user.click(within(f).getAllByRole('button', { name: 'Pick a color' })[0]);
    await user.click(screen.getByRole('button', { name: 'red' }));
    expect(JSON.parse(values().discordCommandLogStyle as string).embed.color).toBe('red');
  }, 20_000);
});
