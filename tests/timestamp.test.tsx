// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '../src/App';
import { useStore } from '../src/store';
import { bareTimestampPositions, createModel, getSchema, validateModel, wrapBareTimestamps } from '../src/core';

Element.prototype.scrollIntoView = () => {};
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };
const slice = (n: string) => readFileSync(join(process.cwd(), 'public/locales', `${n}.json`), 'utf8');

describe('bare {timestamp}', () => {
  it('is found outside <t:…> and outside URLs', () => {
    expect(bareTimestampPositions('<t:{timestamp}:R>')).toEqual([]);
    expect(bareTimestampPositions('died {timestamp}')).toEqual([5]);
    expect(bareTimestampPositions('https://example.com/a.png?t={timestamp}')).toEqual([]);
    expect(bareTimestampPositions('{timestamp} and <t:{timestamp}:f> and {timestamp}')).toHaveLength(2);
  });
  it('is wrapped in the chosen style, wrapped ones stay as they are', () => {
    expect(wrapBareTimestamps('a {timestamp} <t:{timestamp}:f> b {timestamp}', 'R')).toBe('a <t:{timestamp}:R> <t:{timestamp}:f> b <t:{timestamp}:R>');
  });
  it('is a warning in Discord styles; the default config has none', () => {
    const schema = getSchema('common');
    const m = createModel('common', schema);
    expect(validateModel(schema, m).filter((i) => i.code === 'timestamp.bare')).toEqual([]);
    m.values.discordChatStyle.discordSayCommandStyle = '{ "content": "{message} {timestamp}" }';
    m.values.discordChatStyle.discordPlayerDeathCauseStyle = '{death_cause} {timestamp}';
    const found = validateModel(schema, m).filter((i) => i.code === 'timestamp.bare');
    expect(found.map((i) => i.path).sort()).toEqual(['discordChatStyle.discordPlayerDeathCauseStyle', 'discordChatStyle.discordSayCommandStyle']);
    expect(found.every((i) => i.severity === 'warning')).toBe(true);
  });
});

describe('timestamp picker', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', async (url: string) => new Response(slice(/locales\/([^/]+)\.json/.exec(String(url))?.[1] ?? 'en_us'), { status: 200 }));
    useStore.getState().resetFile('common');
    useStore.setState({ mode: 'full', file: 'common', section: 'discord', report: null, lang: 'en', openStyles: { 'discordChatStyle.discordSayCommandStyle': true } });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  const field = () => screen.getByText('discordSayCommandStyle', { selector: 'code' }).closest('.field') as HTMLElement;
  const stored = () => useStore.getState().models.common.values.discordChatStyle?.discordSayCommandStyle as string | undefined;

  it('the {timestamp} chip asks for a format and inserts a Discord timestamp', async () => {
    const user = userEvent.setup();
    render(<App />);
    const f = field();
    await user.click(within(f).getAllByLabelText(/^Message text/)[0]);
    await user.click(within(f).getByRole('button', { name: '{timestamp}' }));
    const dialog = within(f).getByRole('dialog', { name: 'How to show the time' });
    expect(within(dialog).getAllByRole('radio')).toHaveLength(7);
    expect((within(dialog).getByRole('radio', { name: /Relative/ }) as HTMLInputElement).checked).toBe(true);
    await user.click(within(dialog).getByRole('radio', { name: /Short time/ }));
    expect(within(dialog).getByText('<t:{timestamp}:t>')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Insert' }));
    expect(within(f).queryByRole('dialog')).toBeNull();
    expect(JSON.parse(stored()!).content).toContain('<t:{timestamp}:t>');
  });

  it('a plain {timestamp} gets a warning with a one-click fix', async () => {
    const user = userEvent.setup();
    render(<App />);
    const f = field();
    await user.click(within(f).getAllByLabelText(/^Message text/)[0]);
    await user.click(within(f).getByRole('button', { name: '{timestamp}' }));
    await user.click(within(f).getByRole('button', { name: 'Insert plain {timestamp}' }));
    expect(JSON.parse(stored()!).content).toMatch(/\{timestamp\}$/);
    expect(await within(f).findByText(/plain number of seconds/)).toBeTruthy();
    const fix = within(f).getByRole('group', { name: 'Show as:' });
    await user.click(within(fix).getAllByRole('button')[0]); // Relative
    expect(JSON.parse(stored()!).content).toMatch(/<t:\{timestamp\}:R>$/);
    expect(within(f).queryByText(/plain number of seconds/)).toBeNull();
  });

  it('Escape closes the picker without inserting', async () => {
    const user = userEvent.setup();
    render(<App />);
    const f = field();
    await user.click(within(f).getByRole('button', { name: '{timestamp}' }));
    await user.keyboard('{Escape}');
    expect(within(f).queryByRole('dialog')).toBeNull();
    expect(stored()).toBeUndefined();
  });
});
