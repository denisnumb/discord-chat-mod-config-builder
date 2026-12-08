// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '../src/App';
import { useStore } from '../src/store';

Element.prototype.scrollIntoView = () => {};
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };
const slice = (n: string) => readFileSync(join(process.cwd(), 'public/locales', `${n}.json`), 'utf8');

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', async (url: string) => new Response(slice(/locales\/([^/]+)\.json/.exec(String(url))?.[1] ?? 'en_us'), { status: 200 }));
  useStore.getState().resetFile('common');
  useStore.setState({ mode: null, quickStep: 0, file: 'common', section: 'general', report: null, lang: 'en' });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const common = () => useStore.getState().models.common;

describe('setup modes', () => {
  it('starts on the mode choice; the header shows the full mod name', () => {
    render(<App />);
    expect(screen.getByText('Discord & Chat Images')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Quick setup/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Full setup/ })).toBeTruthy();
  });

  it('quick setup: required fields, categories and toggles write into the common model', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Quick setup/ }));
    expect(useStore.getState().mode).toBe('quick');
    fireEvent.change(screen.getByLabelText(/Discord bot token/), { target: { value: 'abc' } });
    expect(common().values[''].discordBotToken).toBe('abc');
    await user.click(screen.getByRole('button', { name: /Next: Discord server/ }));
    fireEvent.change(screen.getByLabelText(/Discord server ID/), { target: { value: '111111111111111111' } });
    fireEvent.change(screen.getByLabelText(/Main channel ID/), { target: { value: '222222222222222222' } });
    expect(common().guilds[0].params).toMatchObject({ guildId: '111111111111111111', defaultChannelId: '222222222222222222' });
    await user.click(screen.getByLabelText('Player deaths'));
    expect(common().guilds[0].overrides.deathsChannelId).toBe('-1');
    await user.click(screen.getByLabelText('Player deaths'));
    expect(common().guilds[0].overrides.deathsChannelId).toBeUndefined();
    await user.click(screen.getByRole('button', { name: /Next: Extras/ }));
    await user.click(screen.getByLabelText(/Messages under the player/));
    expect(common().values.webhookModeConfig?.enableWebhookMode).toBe(true);
    await user.click(screen.getByRole('button', { name: /Next: Done/ }));
    expect(screen.getByText('Everything required is filled in')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Open in full setup/ }));
    expect(useStore.getState().mode).toBe('full');
  });

  it('an imported config opens in the full editor', () => {
    useStore.getState().importText('discordBotToken = "x"\n[[guilds]]\nguildId = "1"\n');
    expect(useStore.getState().mode).toBe('full');
  });
});
