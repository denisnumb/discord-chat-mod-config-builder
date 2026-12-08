import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createModel, getSchema } from '../src/core';
import { interpolateGradient } from '../src/core/colors';
import { toRuns, plainText, applyGradientToComponent, literal } from '../src/preview/component';
import { DISCORD_JSON_KEYS, MC_KEYS, discordSenderFor, hasDiscordPreview, hasMinecraftPreview, renderDiscord, renderMinecraft } from '../src/preview/engine';
import { DEFAULT_SAMPLE, buildEnv, type PreviewSample } from '../src/preview/env';
import { javaFormat } from '../src/preview/format';
import { makeTranslate } from '../src/preview/locale';
import { parseMarkdown } from '../src/preview/markdown';
import { effectiveValue } from '../src/core/model';

const locales = (name: string) => JSON.parse(readFileSync(join(process.cwd(), 'public/locales', `${name}.json`), 'utf8'));
const EN = makeTranslate(locales('en_us'));
const RU = makeTranslate(locales('ru_ru'), locales('en_us'));

const schema = getSchema('common');
const styleDefs = new Map(schema.sections.flatMap((s) => s.params).map((p) => [p.key, p]));
const defaults = (key: string) => String(effectiveValue(styleDefs.get(key)!, undefined));
const NOW = new Date('2026-01-01T12:34:56Z');

function env(sample: Partial<PreviewSample> = {}, tr = EN, edit?: (m: ReturnType<typeof createModel>) => void) {
  const model = createModel('common', schema);
  edit?.(model);
  return buildEnv(model, tr, { ...DEFAULT_SAMPLE, ...sample }, NOW);
}

const summary = (tokens: ReturnType<typeof parseMarkdown>) =>
  tokens.map((t) => ({
    text: t.text,
    ...(t.bold && { bold: true }),
    ...(t.italic && { italic: true }),
    ...(t.underlined && { underlined: true }),
    ...(t.strikethrough && { strike: true }),
    ...(t.obfuscated && { obf: true }),
    ...(t.color !== null && { color: t.color }),
    ...(t.url && { url: t.url }),
  }));

describe('markdown parser (port of MarkdownParser)', () => {
  it('plain text is one token', () => {
    expect(summary(parseMarkdown('hello'))).toEqual([{ text: 'hello' }]);
  });
  it('bold, italic (both spellings), underline, strikethrough, spoiler', () => {
    expect(summary(parseMarkdown('**b**'))).toEqual([{ text: 'b', bold: true }]);
    expect(summary(parseMarkdown('*i* _j_'))).toEqual([{ text: 'i', italic: true }, { text: ' ' }, { text: 'j', italic: true }]);
    expect(summary(parseMarkdown('__u__'))).toEqual([{ text: 'u', underlined: true }]);
    expect(summary(parseMarkdown('~~s~~'))).toEqual([{ text: 's', strike: true }]);
    expect(summary(parseMarkdown('||x||'))).toEqual([{ text: 'x', obf: true }]);
  });
  it('combined markers', () => {
    expect(summary(parseMarkdown('***bi***'))).toEqual([{ text: 'bi', bold: true, italic: true }]);
    expect(summary(parseMarkdown('___ui___'))).toEqual([{ text: 'ui', underlined: true, italic: true }]);
  });
  it('colors: names and hex, range / single / open', () => {
    expect(summary(parseMarkdown('<red>x<red/>'))).toEqual([{ text: 'x', color: 0xff5555 }]);
    expect(summary(parseMarkdown('<#5f78d9>x<#5f78d9/> y'))).toEqual([{ text: 'x', color: 0x5f78d9 }, { text: ' y' }]);
    expect(summary(parseMarkdown('<green/>word rest'))).toEqual([{ text: 'word', color: 0x55ff55 }, { text: ' rest' }]);
    expect(summary(parseMarkdown('a <gold>open'))).toEqual([{ text: 'a ' }, { text: 'open', color: 0xffaa00 }]);
  });
  it('open color tag stops at the next tag and ignores a final line break (java $)', () => {
    expect(summary(parseMarkdown('<red>a<blue>b'))).toEqual([{ text: 'a', color: 0xff5555 }, { text: 'b', color: 0x5555ff }]);
    expect(summary(parseMarkdown('<green>hello\n'))).toEqual([{ text: 'hello', color: 0x55ff55 }, { text: '\n' }]);
  });
  it('unknown color names stay literal text', () => {
    expect(summary(parseMarkdown('<Red>x<Red/>'))[0].text).toBe('<Red>x<Red/>');
  });
  it('gradients', () => {
    const [t] = parseMarkdown('<red;blue>hey</>');
    expect(t.text).toBe('hey');
    expect(t.gradientColors).toEqual([0xff5555, 0x5555ff]);
  });
  it('urls and links', () => {
    expect(summary(parseMarkdown('see https://a.b/c now'))).toEqual([{ text: 'see ' }, { text: 'https://a.b/c', url: 'https://a.b/c' }, { text: ' now' }]);
    expect(summary(parseMarkdown('[site](https://a.b)'))).toEqual([{ text: 'site', url: 'https://a.b' }]);
  });
  it('escaped markers are literal', () => {
    const tokens = parseMarkdown('\\*not italic\\*');
    expect(tokens.map((t) => t.text).join('')).toBe('*not italic*');
    expect(tokens.some((t) => t.italic)).toBe(false);
  });
  it('mod default of minecraftDiscordMessagesStyle', () => {
    const tokens = parseMarkdown('**<#5f78d9>[discord]<#5f78d9/>** <{member}> {message}');
    expect(summary(tokens)).toEqual([{ text: '[discord]', bold: true, color: 0x5f78d9 }, { text: ' <{member}> {message}' }]);
  });
});

describe('component helpers', () => {
  it('gradient interpolation matches ColorUtils', () => {
    expect(interpolateGradient([0xff5555, 0x5555ff], 1, 0.5)).toBe(0xaa55aa);
    const g = applyGradientToComponent(literal('abc'), [0xff5555, 0x5555ff], EN);
    expect(toRuns(g, EN).map((r) => r.style.color)).toEqual([0xff5555, 0xaa55aa, 0x5555ff]);
  });
  it('a single gradient color is solid', () => {
    const g = applyGradientToComponent(literal('ab'), [0x123456], EN);
    expect(toRuns(g, EN).map((r) => [r.text, r.style.color])).toEqual([['ab', 0x123456]]);
  });
  it('javaFormat', () => {
    expect(javaFormat('%1$s died to %2$s (%%)', ['A', 'B'])).toBe('A died to B (%)');
    expect(javaFormat('Online [%d/%d]', [2, 20])).toBe('Online [2/20]');
  });
});

describe('Minecraft previews', () => {
  it('player message', () => {
    expect(plainText(renderMinecraft('minecraftPlayerMessageStyle', defaults, env()), EN)).toBe('<Steve> Hello, world!');
  });
  it('join message: translatable placeholder gets the style of its arguments', () => {
    const c = renderMinecraft('minecraftPlayerJoinedStyle', defaults, env());
    expect(plainText(c, EN)).toBe('Steve joined the game');
    expect(toRuns(c, EN).every((r) => r.style.color === 0xffff55)).toBe(true);
  });
  it('join message in another locale', () => {
    const c = renderMinecraft('minecraftPlayerJoinedStyle', defaults, env({}, RU));
    expect(plainText(c, RU)).toBe('Steve присоединился к игре');
  });
  it('tell messages reorder arguments through the translation', () => {
    const out = renderMinecraft('minecraftTellMessageSentStyle', defaults, env());
    expect(plainText(out, EN).trim()).toBe('You whisper to Notch: Hello, world!');
    const inc = renderMinecraft('minecraftTellMessageReceivedStyle', defaults, env());
    expect(plainText(inc, EN).trim()).toBe('Notch whispers to you: Hello, world!');
  });
  it('advancement', () => {
    const c = renderMinecraft('minecraftPlayerAdvancementTaskStyle', defaults, env());
    expect(plainText(c, EN).trim()).toBe('Steve has made the advancement [Diamonds!]');
  });
  it('discord message uses the markdown converter and the link color', () => {
    const c = renderMinecraft('minecraftDiscordMessagesStyle', defaults, env());
    expect(plainText(c, EN)).toBe('[discord] <Notch> Hello from Discord! Check https://example.com');
    const link = toRuns(c, EN).filter((r) => r.style.click);
    expect(link.length).toBeGreaterThan(0);
    expect(link[0].style.color).toBe(0x00b7ff);
    expect(toRuns(c, EN).find((r) => r.text === 'Discord')?.style.bold).toBe(true);
  });
  it('time placeholders use utcOffsetHours', () => {
    const e = env({}, EN, (m) => { m.values[''].utcOffsetHours = 5; });
    const get = (k: string) => (k === 'minecraftPlayerMessageStyle' ? '{HH}:{MM}:{SS} {player}' : defaults(k));
    expect(plainText(renderMinecraft('minecraftPlayerMessageStyle', get, e), EN)).toBe('17:34:56 Steve');
  });
  it('placeholders that are not available for the type stay literal', () => {
    const get = (k: string) => (k === 'minecraftPlayerLeftStyle' ? '{player} {message}' : defaults(k));
    expect(plainText(renderMinecraft('minecraftPlayerLeftStyle', get, env()), EN)).toBe('Steve {message}');
  });
  it('coordinates need {player} in the type', () => {
    const get = (k: string) => (k === 'minecraftTellMessageSentStyle' ? '{x} {receiver}' : defaults(k));
    expect(plainText(renderMinecraft('minecraftTellMessageSentStyle', get, env()), EN)).toBe('{x} Notch');
    const get2 = (k: string) => (k === 'minecraftPlayerMessageStyle' ? '{x},{y},{z} {dimension}' : defaults(k));
    expect(plainText(renderMinecraft('minecraftPlayerMessageStyle', get2, env()), EN)).toBe('128,64,-300 Overworld');
  });
  it('death message assembled from four styles', () => {
    expect(plainText(renderMinecraft('minecraftPlayerDeathCauseStyle', defaults, env()), EN)).toBe('Steve was slain by Notch using [Excalibur]');
    const get = (k: string) => (k === 'minecraftPlayerDeathNameStyle' ? '<red>{player}<red/>' : defaults(k));
    const runs = toRuns(renderMinecraft('minecraftPlayerDeathNameStyle', get, env()), EN);
    expect(runs.find((r) => r.text === 'Steve')?.style.color).toBe(0xff5555);
    expect(plainText(renderMinecraft('minecraftPlayerDeathCauseStyle', defaults, env({ death: 'mob' })), EN)).toBe('Steve was slain by Zombie');
    expect(plainText(renderMinecraft('minecraftPlayerDeathCauseStyle', defaults, env({ death: 'environment' })), EN)).toBe('Steve drowned');
  });
  it('every default minecraft style renders without throwing', () => {
    for (const key of MC_KEYS) expect(() => renderMinecraft(key, defaults, env())).not.toThrow();
  });
});

describe('Discord previews', () => {
  it('every default json style renders into a valid message', () => {
    for (const key of DISCORD_JSON_KEYS) {
      const r = renderDiscord(key, defaults, env());
      expect(r.kind, key).toBe('json');
      if (r.kind === 'json') expect(r.render.ok, `${key}: ${JSON.stringify(r.render)}`).toBe(true);
    }
  });
  const body = (key: string, e = env(), get = defaults) => {
    const r = renderDiscord(key, get, e);
    if (r.kind !== 'json' || !r.render.ok) throw new Error('not rendered: ' + JSON.stringify(r));
    return r.render.body;
  };
  it('translatable placeholders are filled from the locale without %s and punctuation', () => {
    const get = (k: string) => (k === 'discordPlayerJoinedStyle' ? '{ "content": "{player} {multiplayer.player.joined}" }' : defaults(k));
    expect(body('discordPlayerJoinedStyle', env(), get).content).toBe('Steve joined the game');
    expect(body('discordServerStartedMessageStyle').embeds[0] ?? body('discordServerStartedMessageStyle').content).toBeTruthy();
  });
  it('values are JSON-escaped', () => {
    const get = (k: string) => (k === 'discordTellrawCommandStyle' ? '{ "content": "{message}" }' : defaults(k));
    expect(body('discordTellrawCommandStyle', env({ message: 'say "hi" \\o/' }), get).content).toBe('say "hi" \\o/');
  });
  it('string colors are parsed like the mod; bad ones are dropped', () => {
    const mk = (c: string) => (k: string) => (k === 'discordTellrawCommandStyle' ? `{ "embed": { "description": "x", "color": "${c}" } }` : defaults(k));
    expect(body('discordTellrawCommandStyle', env(), mk('#F1C40F')).embeds[0].color).toBe(0xf1c40f);
    expect(body('discordTellrawCommandStyle', env(), mk('Red')).embeds[0].color).toBeUndefined();
  });
  it('invalid json produces an error, not an exception', () => {
    const r = renderDiscord('discordTellrawCommandStyle', (k) => (k === 'discordTellrawCommandStyle' ? '{ nope' : defaults(k)), env());
    expect(r.kind === 'json' && !r.render.ok).toBe(true);
  });
  it('command log shows the command (intended behavior)', () => {
    expect(body('discordCommandLogStyle').embeds[0].description).toBe('`/gamemode creative`');
  });
  it('pinned status with the translated "Online [x/y]"', () => {
    const b = body('discordPinnedStatusMessageStyle');
    expect(JSON.stringify(b)).toContain('Online [5/20]');
  });
  it('death message formats the translated cause with the three sub-styles', () => {
    const b = body('discordPlayerDeathMessageStyle');
    expect(JSON.stringify(b)).toContain('was slain by');
    const get = (k: string) => (k === 'discordPlayerDeathNameStyle' ? '**{player}**' : defaults(k));
    expect(JSON.stringify(body('discordPlayerDeathNameStyle', env(), get))).toContain('**Steve** was slain by');
  });
  it('plain string styles produce text', () => {
    expect(renderDiscord('discordGuildForwardedMessageWebhookUsernameStyle', defaults, env())).toMatchObject({ kind: 'text' });
  });
  it('pinned status builds the player list from the nickname style and delimiter, escaping underscores', () => {
    const get = (k: string) =>
      k === 'discordPinnedStatusMessagePlayerListNicknameStyle' ? '{counter}. {player}' : k === 'discordPinnedStatusMessagePlayerListDelimiter' ? ' | ' : defaults(k);
    const text = JSON.stringify(body('discordPinnedStatusMessageStyle', env(), get));
    expect(text).toContain('1. Notch | 2. Steve | 3. Alex | 4. Jeb | 5. Dinnerbone');
    const inTicks = (k: string) => (k === 'discordPinnedStatusMessagePlayerListNicknameStyle' ? '`{player}`' : defaults(k));
    expect(JSON.stringify(body('discordPinnedStatusMessageStyle', env(), inTicks))).toContain('`Dinnerbone`');
  });
  it('webhook avatar template placeholders', () => {
    const e = env({}, EN, (m) => { m.values.webhookModeConfig.webhookPlayerAvatarUrl = 'https://mc-heads.net/avatar/<name>'; });
    const get = (k: string) => (k === 'discordTellrawCommandStyle' ? '{ "content": "{message}" }' : k === 'discordPlayerMessageStyle' ? '{ "content": "{player_avatar_url}" }' : defaults(k));
    expect(body('discordPlayerMessageStyle', e, get).content).toBe('https://mc-heads.net/avatar/Steve');
  });
});

describe('Discord sender', () => {
  const on = (m: ReturnType<typeof createModel>) => { m.values.webhookModeConfig.enableWebhookMode = true; m.values.webhookModeConfig.webhookServerName = 'My Discord Server'; };
  it('bot sends everything while webhook mode is off', () => {
    const r = discordSenderFor('discordPlayerMessageStyle', defaults, env());
    expect(r.sender.bot).toBe(true);
    expect(r.usedNow).toBe(true);
    expect(discordSenderFor('discordPlayerMessageWebhookStyle', defaults, env()).usedNow).toBe(false);
  });
  it('in webhook mode chat is sent as the player, the rest as the server name (discord -> DC)', () => {
    const e = env({}, EN, on);
    const chat = discordSenderFor('discordPlayerMessageWebhookStyle', defaults, e);
    expect(chat.sender).toMatchObject({ name: 'Steve', bot: true });
    expect(chat.usedNow).toBe(true);
    expect(discordSenderFor('discordPlayerMessageStyle', defaults, e).usedNow).toBe(false);
    expect(discordSenderFor('discordPlayerJoinedStyle', defaults, e).sender.name).toBe('My DC Server');
  });
  it('forwarded messages use the username style in webhook mode', () => {
    const e = env({}, EN, on);
    const r = discordSenderFor('discordGuildForwardedMessageStyle', defaults, e);
    expect(r.usedNow).toBe(false);
    expect(r.sender.name.length).toBeGreaterThan(0);
  });
});

describe('preview coverage', () => {
  // A new style parameter in a future mod version fails here (the app itself shows "no preview yet" instead of crashing):
  // add a case for it in src/preview/engine.ts (renderMinecraft / renderDiscord and MC_KEYS / DISCORD_JSON_KEYS).
  it('every style parameter of the schema has a preview', () => {
    const s = getSchema('common');
    const mc = s.sections.find((x) => x.id === 'minecraftChatStyle')!.params.filter((p) => p.kind === 'mc-template').map((p) => p.key);
    const dc = s.sections.find((x) => x.id === 'discordChatStyle')!.params.map((p) => p.key);
    expect(mc.filter((k) => !hasMinecraftPreview(k))).toEqual([]);
    expect(dc.filter((k) => !hasDiscordPreview(k))).toEqual([]);
    expect(hasDiscordPreview('discordSomeFutureStyle')).toBe(false);
  });
});
