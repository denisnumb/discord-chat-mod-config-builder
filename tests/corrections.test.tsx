// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '../src/App';
import { getSchema } from '../src/core';
import { LANGS, paramTitle } from '../src/i18n';
import { buildEnv, DEFAULT_SAMPLE } from '../src/preview/env';
import { discordSenderFor, renderDiscord } from '../src/preview/engine';
import { BUILTIN_IMAGE } from '../src/preview/sampleImage';
import { loadTranslate } from '../src/preview/locale';
import { formatDiscordTimestamp } from '../src/ui/preview/discordMarkdown';
import { useStore } from '../src/store';

Element.prototype.scrollIntoView = () => {};
const slice = (n: string) => readFileSync(join(process.cwd(), 'public/locales', `${n}.json`), 'utf8');

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', async (url: string) => new Response(slice(/locales\/([^/]+)\.json/.exec(String(url))?.[1] ?? 'en_us'), { status: 200 }));
  useStore.getState().resetFile('common');
  useStore.getState().resetSample();
  useStore.setState({ mode: 'full', file: 'common', section: 'general', report: null, lang: 'en' });
  useStore.getState().setAllStylesOpen(true);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('titles', () => {
  it('every parameter has a human-readable title in every language', () => {
    const params = [...getSchema('common').sections, getSchema('common').root, ...getSchema('client').sections, getSchema('client').root]
      .flatMap((t) => t.params)
      .concat(getSchema('common').guild!.params, getSchema('common').guild!.slash.params, getSchema('common').guild!.role.params, getSchema('common').guild!.overrides.params.filter((p) => p.key === 'duplicateMessages'));
    for (const lang of LANGS) {
      for (const p of params) expect(lang.titles?.[p.path] ?? p.path, `${lang.code} ${p.path}`).not.toBe(p.path);
    }
    expect(paramTitle('ru', params.find((p) => p.key === 'modLocale')!)).toBe('Локализация мода');
  });
});

describe('field header', () => {
  it('shows the title with the toml key under it', () => {
    render(<App />);
    expect(screen.getByText('Mod language')).toBeTruthy();
    expect(screen.getByText('modLocale', { selector: 'code' })).toBeTruthy();
  });

  it('keeps the bot permission list out of the token description', () => {
    render(<App />);
    expect(screen.queryByText('VIEW_CHANNEL', { selector: 'code' })).toBeNull();
  });

  it('typing into the token field keeps focus and does not flag the field as modified', async () => {
    const user = userEvent.setup();
    render(<App />);
    const token = screen.getByLabelText(/discordBotToken/) as HTMLInputElement;
    await user.click(token);
    await user.keyboard('abc');
    expect(document.activeElement).toBe(screen.getByLabelText(/discordBotToken/));
    expect((screen.getByLabelText(/discordBotToken/) as HTMLInputElement).value).toBe('abc');
    expect(screen.getByLabelText(/discordBotToken/).closest('.field')!.classList.contains('is-modified')).toBe(false);
  });

  it('placeholders in descriptions are shown as code', () => {
    useStore.setState({ lang: 'ru' });
    render(<App />);
    expect(screen.getAllByText('{HH}', { selector: 'code' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('{SS}', { selector: 'code' }).length).toBeGreaterThan(0);
  });
});

describe('global preview data', () => {
  it('is available from any section', () => {
    useStore.setState({ section: 'logs' });
    render(<App />);
    expect(screen.getByText('Preview sample data')).toBeTruthy();
  });
});

describe('time preview', () => {
  it('ticks every second', async () => {
    vi.useFakeTimers();
    try {
      render(<App />);
      await act(async () => { await vi.advanceTimersByTimeAsync(50); });
      const utc = () => screen.getByText(/Now \(UTC\)/, { selector: 'div' }).textContent;
      const before = utc();
      await act(async () => { vi.advanceTimersByTime(3000); });
      expect(utc()).not.toBe(before);
    } finally { vi.useRealTimers(); }
  });
});

describe('presence preview', () => {
  it('has no status line when disabled', async () => {
    useStore.getState().setValue('common', '', 'enableBotPresenceStatus', false);
    render(<App />);
    expect(await screen.findByText('Bot')).toBeTruthy();
    expect(screen.queryByText(/no status/)).toBeNull();
    expect(document.querySelector('.dc-status')).toBeNull();
  });
});

describe('guild fields', () => {
  const open = async () => {
    const user = userEvent.setup();
    useStore.setState({ section: 'guilds' });
    if (useStore.getState().models.common.guilds.length === 0) useStore.getState().addGuild();
    render(<App />);
    return user;
  };

  it('pinned status has no "disabled" option', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Channels' }));
    const g = screen.getByRole('radiogroup', { name: 'Pinned status message' });
    expect(within(g).queryByLabelText('Disabled')).toBeNull();
    expect(within(g).getByLabelText('Main channel')).toBeTruthy();
  });

  it('there is no permission mode and no default allow/deny any more', async () => {
    await open();
    expect(screen.queryByRole('radio', { name: 'top-role' })).toBeNull();
    expect(screen.queryByText('slashCommandPermissions.mode')).toBeNull();
  });

  it('"Allow all" puts * into a role list and blocks other commands', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: /Slash command permissions/ }));
    await user.click(screen.getByRole('button', { name: /Add role/ }));
    await user.click(screen.getAllByRole('button', { name: 'Allow all' })[0]);
    expect(useStore.getState().models.common.guilds[0].slash.roles.at(-1)!.allow).toEqual(['*']);
    expect((screen.getAllByPlaceholderText(/already covers/)[0] as HTMLInputElement).disabled).toBe(true);
  });

  it('guild subsections start collapsed and can be expanded', async () => {
    const user = await open();
    const toggle = screen.getByRole('button', { name: 'Channels' });
    for (const name of ['Channels', 'Account linking', 'Mod channels', 'Slash command permissions (/cmd)'])
      expect(within(screen.getByRole('region', { name: /Server.*1/ })).getByRole('button', { name }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Player deaths')).toBeNull();
    await user.click(toggle);
    expect(screen.getByText('Player deaths')).toBeTruthy();
  });

  it('warns about a logs channel while server logs are off', async () => {
    const user = await open();
    await user.type(screen.getAllByLabelText(/serverLogsChannelId/)[0], '123456789012345678');
    expect(screen.getAllByText(/nothing will be sent to this channel/).length).toBeGreaterThan(0);
  });
});

describe('minecraft styles', () => {
  it('death parts share one block and one preview; Discord messages style has no customization warning', async () => {
    useStore.setState({ section: 'minecraft' });
    render(<App />);
    const group = screen.getByText('minecraftPlayerDeathWeaponStyle', { selector: 'code' }).closest('.style-group') as HTMLElement;
    expect(group.querySelectorAll('.preview').length).toBe(1);
    expect(within(group).getByText('minecraftPlayerDeathCauseStyle', { selector: 'code' })).toBeTruthy();
    const dm = screen.getByText('minecraftDiscordMessagesStyle', { selector: 'code' }).closest('.field') as HTMLElement;
    expect(within(dm).queryByText(/leaves Minecraft chat unchanged/)).toBeNull();
    const pm = screen.getByText('minecraftPlayerMessageStyle', { selector: 'code' }).closest('.field') as HTMLElement;
    expect(within(pm).getByText(/leaves Minecraft chat unchanged/)).toBeTruthy();
  });
});

describe('discord styles', () => {
  it('embed is added and removed with buttons', async () => {
    const user = userEvent.setup();
    useStore.setState({ section: 'discord' });
    render(<App />);
    const f = screen.getByText('discordSayCommandStyle', { selector: 'code' }).closest('.field') as HTMLElement;
    const has = () => JSON.parse(String(useStore.getState().models.common.values.discordChatStyle?.discordSayCommandStyle ?? '{}'));
    await user.click(within(f).getByRole('button', { name: /Add embed/ }));
    expect(has().embed).toBeDefined();
    expect(within(f).queryByRole('button', { name: /Add embed/ })).toBeNull();
    await user.click(within(f).getByRole('button', { name: /Remove embed/ }));
    expect(has().embed).toBeUndefined();
  });

  it('inline field toggles the layout class', async () => {
    const user = userEvent.setup();
    useStore.setState({ section: 'discord' });
    useStore.getState().setValue('common', 'discordChatStyle', 'discordSayCommandStyle', JSON.stringify({ embed: { description: 'x', fields: [{ name: 'a', value: 'b' }] } }));
    render(<App />);
    const f = screen.getByText('discordSayCommandStyle', { selector: 'code' }).closest('.field') as HTMLElement;
    expect(f.querySelector('.dc-field.is-inline')).toBeNull();
    await user.click(within(f).getByLabelText(/Inline with neighbours/));
    expect(f.querySelector('.dc-field.is-inline')).not.toBeNull();
  });

  it('death and pinned status parameters share one preview', () => {
    useStore.setState({ section: 'discord' });
    render(<App />);
    for (const key of ['discordPlayerDeathNameStyle', 'discordPinnedStatusMessagePlayerListDelimiter']) {
      const group = screen.getByText(key, { selector: 'code' }).closest('.style-group') as HTMLElement;
      expect(group.querySelectorAll('.preview').length).toBe(1);
    }
  });
});

describe('engine', () => {
  const get = (key: string) => {
    const def = getSchema('common').sections.flatMap((s) => s.params).find((p) => p.key === key)!;
    return String(def.default);
  };
  const env = async (webhook: boolean, sample = DEFAULT_SAMPLE) => {
    const model = structuredClone(useStore.getState().models.common);
    model.values.webhookModeConfig = { enableWebhookMode: webhook };
    return buildEnv(model, await loadTranslate('en_us'), sample);
  };

  it('webhook senders carry the app tag, other messages use the server webhook name', async () => {
    const e = await env(true);
    expect(discordSenderFor('discordPlayerMessageWebhookStyle', get, e).sender).toMatchObject({ name: 'Steve', bot: true });
    expect(discordSenderFor('discordSayCommandStyle', get, e).sender.name).toBe('Minecraft Server');
  });

  it('regular styles: bot without webhook mode, server webhook with it; *WebhookStyle: always the player', async () => {
    const on = await env(true);
    const off = await env(false);
    expect(discordSenderFor('discordImageMessageStyle', get, on).sender.name).toBe('Minecraft Server');
    expect(discordSenderFor('discordImageMessageStyle', get, off).sender.name).toBe('Bot');
    expect(discordSenderFor('discordImageMessageWebhookStyle', get, off).sender.name).toBe('Steve');
    expect(discordSenderFor('discordPlayerMessageStyle', get, on).sender.name).toBe('Minecraft Server');
  });

  it('image message: attached when the template has no {image_url}, embedded otherwise', async () => {
    const e = await env(false);
    const r = renderDiscord('discordImageMessageStyle', get, e);
    expect(r.kind === 'json' && r.render.ok && r.render.body.attachments).toEqual([BUILTIN_IMAGE]);
    const withEmbed = (k: string) => (k === 'discordImageMessageStyle' ? '{"embed":{"image":{"url":"{image_url}"}}}' : get(k));
    const r2 = renderDiscord('discordImageMessageStyle', withEmbed, e);
    expect(r2.kind === 'json' && r2.render.ok && r2.render.body.attachments).toBeUndefined();
    expect(r2.kind === 'json' && r2.render.ok && r2.render.body.embeds[0].image?.url).toBe(BUILTIN_IMAGE);
  });
});

describe('embed markdown', () => {
  it('title and field names support bold and italic', async () => {
    useStore.setState({ section: 'discord' });
    useStore.getState().setValue('common', 'discordChatStyle', 'discordSayCommandStyle', JSON.stringify({ embed: { title: '**B** *I*', fields: [{ name: '__u__ **n**', value: 'v' }] } }));
    render(<App />);
    const f = screen.getByText('discordSayCommandStyle', { selector: 'code' }).closest('.field') as HTMLElement;
    await waitFor(() => expect(f.querySelector('.dc-embed-title strong')?.textContent).toBe('B'));
    expect(f.querySelector('.dc-embed-title em')?.textContent).toBe('I');
    expect(f.querySelector('.dc-field-name strong')?.textContent).toBe('n');
  });
});

describe('discord timestamps', () => {
  it('formats the <t:unix:style> variants', () => {
    const now = Date.UTC(2026, 9, 11, 12, 0, 0);
    const unix = now / 1000 - 3600 * 2;
    expect(formatDiscordTimestamp(unix, 'R', 'en', now)).toBe('2 hours ago');
    expect(formatDiscordTimestamp(unix, 'D', 'en', now)).toMatch(/2026/);
    expect(formatDiscordTimestamp(unix, 'R', 'ru', now)).toMatch(/назад/);
  });

  it('renders <t:..> instead of the raw text', async () => {
    useStore.setState({ section: 'discord' });
    useStore.getState().setValue('common', 'discordChatStyle', 'discordSayCommandStyle', JSON.stringify({ content: 'at <t:1791725495:R>' }));
    render(<App />);
    const f = screen.getByText('discordSayCommandStyle', { selector: 'code' }).closest('.field') as HTMLElement;
    await waitFor(() => expect(f.querySelector('.dc-timestamp')).not.toBeNull());
    expect(f.querySelector('.dc-content')!.textContent).not.toContain('<t:');
  });
});

describe('image preview', () => {
  it('a changed url gets a fresh attempt after an earlier failure', async () => {
    useStore.setState({ section: 'webhook' });
    render(<App />);
    const input = screen.getByLabelText(/webhookServerAvatarUrl/) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'https://example.invalid/a.png' } });
    const img = await screen.findAllByRole('img', { hidden: true }).catch(() => []);
    void img;
    const broken = document.querySelector('.avatar-prev img');
    if (broken) fireEvent.error(broken);
    expect(document.querySelector('.avatar-prev .avatar-missing')).not.toBeNull();
    fireEvent.change(input, { target: { value: 'https://example.invalid/b.png' } });
    expect(document.querySelector('.avatar-prev img')).not.toBeNull();
  });
});

describe('embed builder parts', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>, json: object) => {
    useStore.setState({ section: 'discord', openStyles: { 'discordChatStyle.discordSayCommandStyle': true } });
    useStore.getState().setValue('common', 'discordChatStyle', 'discordSayCommandStyle', JSON.stringify(json));
    render(<App />);
    expect(user).toBeTruthy();
    return screen.getByText('discordSayCommandStyle', { selector: 'code' }).closest('.field') as HTMLElement;
  };
  const stored = () => JSON.parse(useStore.getState().models.common.values.discordChatStyle?.discordSayCommandStyle as string);

  it('shows title, description and color; the rest is added on demand', async () => {
    const user = userEvent.setup();
    const f = await open(user, { embed: { description: 'x' } });
    expect(within(f).getAllByLabelText(/^Title/).length).toBeGreaterThan(0);
    expect(within(f).queryByLabelText(/^Name/)).toBeNull();
    await user.click(within(f).getByRole('button', { name: /Add author/ }));
    const name = within(f).getByLabelText(/^Name/);
    expect(document.activeElement).toBe(name);
    await user.type(name, 'Steve');
    expect(stored().embed.author).toEqual({ name: 'Steve' });
    await user.click(within(f).getByRole('button', { name: 'Remove: Author' }));
    expect(stored().embed.author).toBeUndefined();
    expect(within(f).getByRole('button', { name: /Add author/ })).toBeTruthy();
  });

  it('a new timestamp starts as {datetime}', async () => {
    const user = userEvent.setup();
    const f = await open(user, { embed: { description: 'x' } });
    await user.click(within(f).getByRole('button', { name: /Add time/ }));
    expect(stored().embed.timestamp).toBe('{datetime}');
    expect(within(f).queryByRole('button', { name: /Add time/ })).toBeNull();
  });

  it('parts present in the template are shown right away', async () => {
    const user = userEvent.setup();
    const f = await open(user, { embed: { description: 'x', footer: { text: 'f' } } });
    expect((within(f).getByLabelText(/^Text/) as HTMLInputElement).value).toBe('f');
    expect(within(f).queryByRole('button', { name: /Add footer/ })).toBeNull();
  });
});
