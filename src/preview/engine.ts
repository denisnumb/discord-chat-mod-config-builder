/**
 * Renders one style parameter the way the mod would for the sample data in `env`.
 * Pure functions: the UI passes a getter for the *current* raw values of the style parameters
 * (death messages are assembled from four of them) and the environment (locale, webhook mode, utc offset...).
 */
import { getSchema } from '../core/schema';
import { permissionText } from './permissionText';
import { append, literal, plainText, translatable, type McComponent } from './component';
import { JsonTemplate, applyStringTemplate, type DiscordRender } from './discordTemplate';
import type { PreviewEnv } from './env';
import { javaFormat } from './format';
import { convertTokens, MessageTemplate, type McContext, type McParams } from './mcTemplate';
import { parseMarkdown } from './markdown';
import { resolveSampleImage } from './sampleImage';
import iconSword from '../assets/diamond_sword.png';
import iconDiamonds from '../assets/advancements/mine_diamond.png';
import iconElytra from '../assets/advancements/elytra.png';
import iconNetheriteArmor from '../assets/advancements/netherite_armor.png';

export type StyleGetter = (key: string) => string;

const baseCache = new Map<string, string[]>();
/** Base placeholders ("Parameters:" line) of a style parameter, from the schema. */
export function baseOf(key: string): string[] {
  let b = baseCache.get(key);
  if (!b) {
    const schema = getSchema('common');
    const def = schema.sections.flatMap((s) => s.params).find((p) => p.key === key);
    b = def?.placeholders ?? [];
    baseCache.set(key, b);
  }
  return b;
}

const ctxOf = (env: PreviewEnv): McContext => ({ translate: env.translate, linkColors: env.linkColors });
const pad2 = (n: number) => String(n).padStart(2, '0');

/** JavaUtils.getDateTimeWithUtcOffset -> wall clock fields. */
export function clock(env: PreviewEnv) {
  const shifted = new Date(env.now.getTime() + env.utcOffsetHours * 3_600_000);
  return { HH: pad2(shifted.getUTCHours()), MM: pad2(shifted.getUTCMinutes()), SS: pad2(shifted.getUTCSeconds()) };
}

// --- Minecraft side ------------------------------------------------------------------------------------------------

export const MC_KEYS = [
  'minecraftDiscordMessagesStyle', 'minecraftPlayerMessageStyle', 'minecraftPlayerJoinedStyle', 'minecraftPlayerLeftStyle',
  'minecraftPlayerDeathCauseStyle', 'minecraftPlayerDeathNameStyle', 'minecraftPlayerDeathSecondEntityNameStyle',
  'minecraftPlayerDeathWeaponStyle', 'minecraftPlayerAdvancementTaskStyle', 'minecraftPlayerAdvancementGoalStyle',
  'minecraftPlayerAdvancementChallengeStyle', 'minecraftTeamMessageSentStyle', 'minecraftTeamMessageReceivedStyle',
  'minecraftTellMessageSentStyle', 'minecraftTellMessageReceivedStyle', 'minecraftSayCommandStyle', 'minecraftMeCommandStyle',
] as const;

const DEATH_MC_KEYS = new Set<string>([
  'minecraftPlayerDeathCauseStyle', 'minecraftPlayerDeathNameStyle', 'minecraftPlayerDeathSecondEntityNameStyle',
  'minecraftPlayerDeathWeaponStyle',
]);

function commonMc(env: PreviewEnv, withPosition: boolean): McParams {
  const c = clock(env);
  const p: McParams = new Map([['HH', literal(c.HH)], ['MM', literal(c.MM)], ['SS', literal(c.SS)]]);
  if (withPosition) {
    p.set('prefix', permissionText(env.sample.prefix));
    p.set('suffix', permissionText(env.sample.suffix));
    p.set('x', literal(String(env.sample.x)));
    p.set('y', literal(String(env.sample.y)));
    p.set('z', literal(String(env.sample.z)));
    p.set('dimension', literal(env.sample.dimension));
  }
  return p;
}

/** The text shown in chat for an item: "[name]", italic for custom names; plain white unless the template colors it. */
function itemComponent(name: string): McComponent {
  // one unstyled root so a template color covers the brackets too (not only the name and "]")
  return append(literal(''), literal('['), literal(name, { italic: true }), literal(']'));
}

const ADVANCEMENTS = {
  minecraftPlayerAdvancementTaskStyle: 'advancements.story.mine_diamond.title',
  minecraftPlayerAdvancementGoalStyle: 'advancements.end.elytra.title',
  minecraftPlayerAdvancementChallengeStyle: 'advancements.nether.netherite_armor.title',
} as const;

interface DeathScenario {
  key: string;
  killer?: McComponent;
  weapon?: McComponent;
}

function deathScenario(env: PreviewEnv): DeathScenario {
  const s = env.sample;
  switch (s.death) {
    case 'weapon': return { key: 'death.attack.player.item', killer: literal(s.otherPlayer), weapon: itemComponent(s.weaponName) };
    case 'mob': return { key: 'death.attack.mob', killer: translatable('entity.minecraft.zombie', []) };
    default: return { key: 'death.attack.drown' };
  }
}

/** MinecraftMessageFormatter.getStyledDeathMessage */
function minecraftDeath(get: StyleGetter, env: PreviewEnv): McComponent {
  const ctx = ctxOf(env);
  const sc = deathScenario(env);
  const args: McComponent[] = [];

  const name = new MessageTemplate(get('minecraftPlayerDeathNameStyle'), baseOf('minecraftPlayerDeathNameStyle'));
  args.push(name.applyParameters(new Map([...commonMc(env, true), ['player', literal(env.sample.player)]]), ctx));
  if (sc.killer) {
    const t = new MessageTemplate(get('minecraftPlayerDeathSecondEntityNameStyle'), baseOf('minecraftPlayerDeathSecondEntityNameStyle'));
    args.push(t.applyParameters(new Map([...commonMc(env, false), ['second_entity', sc.killer]]), ctx));
  }
  if (sc.weapon) {
    const t = new MessageTemplate(get('minecraftPlayerDeathWeaponStyle'), baseOf('minecraftPlayerDeathWeaponStyle'));
    args.push(t.applyParameters(new Map([...commonMc(env, false), ['item', sc.weapon]]), ctx));
  }

  const cause = translatable(sc.key, args);
  const causeTemplate = new MessageTemplate(get('minecraftPlayerDeathCauseStyle'), baseOf('minecraftPlayerDeathCauseStyle'));
  return causeTemplate.applyParameters(new Map([...commonMc(env, true), ['death_cause', cause]]), ctx);
}

/** Can the engine render this minecraft*Style? New style parameters of a future mod version need a case in renderMinecraft. */
export const hasMinecraftPreview = (key: string): boolean => (MC_KEYS as readonly string[]).includes(key);

export function renderMinecraft(key: string, get: StyleGetter, env: PreviewEnv): McComponent {
  const ctx = ctxOf(env);
  const s = env.sample;
  if (DEATH_MC_KEYS.has(key)) return minecraftDeath(get, env);

  const template = new MessageTemplate(get(key), baseOf(key));
  const params = commonMc(env, true);
  const player = literal(s.player);
  const message = literal(s.message);

  switch (key) {
    case 'minecraftDiscordMessagesStyle':
      params.set('guild', literal(s.guild));
      params.set('member', literal(s.member));
      params.set('message', convertTokens(parseMarkdown(s.discordMessage), ctx));
      break;
    case 'minecraftPlayerMessageStyle':
    case 'minecraftSayCommandStyle':
    case 'minecraftMeCommandStyle':
      params.set('player', player);
      params.set('message', message);
      break;
    case 'minecraftTeamMessageSentStyle':
    case 'minecraftTeamMessageReceivedStyle':
      params.set('team', literal(s.team));
      params.set('player', player);
      params.set('message', message);
      break;
    case 'minecraftTellMessageSentStyle':
      params.set('receiver', literal(s.otherPlayer));
      params.set('message', message);
      break;
    case 'minecraftTellMessageReceivedStyle':
      params.set('sender', literal(s.otherPlayer));
      params.set('message', message);
      break;
    case 'minecraftPlayerJoinedStyle':
    case 'minecraftPlayerLeftStyle':
      params.set('player', player);
      break;
    case 'minecraftPlayerAdvancementTaskStyle':
    case 'minecraftPlayerAdvancementGoalStyle':
    case 'minecraftPlayerAdvancementChallengeStyle': {
      params.set('player', player);
      const title = translatable(ADVANCEMENTS[key], []);
      const adv = append(literal('['), title, literal(']'));
      // the mod puts the (styled) title into a hover; styling of the placeholder is applied by the template itself
      params.set('advancement', adv);
      break;
    }
    default:
      throw new Error(`Not a Minecraft style: ${key}`);
  }
  return template.applyParameters(params, ctx);
}

// --- Discord side --------------------------------------------------------------------------------------------------

/** PlayerAvatarProvider (network parts replaced by fixed samples). */
export function playerAvatarUrl(env: PreviewEnv): string {
  const tpl = env.webhook.playerAvatarUrl;
  return tpl
    .split('<name>').join(env.sample.player)
    .split('<uuid>').join('8667ba71-b85a-4004-af54-457a9734eed7')
    .split('<texture>').join('1a4a5ad2b8b9e9c2d0a3f1b3b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8091a2b');
}

function timeParams(env: PreviewEnv): Map<string, string> {
  return new Map([
    ['timestamp', String(Math.floor(env.now.getTime() / 1000))],
    ['datetime', env.now.toISOString().replace(/\.\d{3}Z$/, 'Z')],
  ]);
}

function playerParams(env: PreviewEnv, name = env.sample.player): Map<string, string> {
  const s = env.sample;
  return new Map([
    ['player', name], ['prefix', plainText(permissionText(s.prefix), env.translate)], ['suffix', plainText(permissionText(s.suffix), env.translate)],
    ['player_avatar_url', playerAvatarUrl(env)],
    ['x', String(s.x)], ['y', String(s.y)], ['z', String(s.z)], ['dimension', s.dimension],
  ]);
}

export const DISCORD_JSON_KEYS = [
  'discordItemDisplayStyle', 'discordPlayerMessageStyle', 'discordPlayerMessageWebhookStyle', 'discordPlayerJoinedStyle', 'discordPlayerLeftStyle',
  'discordPlayerDeathMessageStyle', 'discordPlayerAdvancementTaskStyle', 'discordPlayerAdvancementGoalStyle',
  'discordPlayerAdvancementChallengeStyle', 'discordSayCommandStyle', 'discordMeCommandStyle', 'discordMeCommandWebhookStyle',
  'discordTellrawCommandStyle', 'discordCommandLogStyle', 'discordImageMessageStyle', 'discordImageMessageWebhookStyle',
  'discordServerStartedMessageStyle', 'discordLocalServerStartedMessageStyle', 'discordServerClosedMessageStyle',
  'discordPinnedStatusMessageServerUnavailableStyle', 'discordPinnedStatusMessageServerAvailableStyle',
  'discordPinnedStatusMessageStyle', 'discordGuildForwardedMessageStyle',
] as const;

const DEATH_DISCORD_KEYS = new Set<string>([
  'discordPlayerDeathCauseStyle', 'discordPlayerDeathNameStyle', 'discordPlayerDeathSecondEntityStyle',
  'discordPlayerDeathWeaponStyle', 'discordPlayerDeathMessageStyle',
]);

/** Bundled pictures of the sample advancements (the mod sends a link to the real icon). */
const ADVANCEMENT_ICONS: Record<string, string> = {
  discordPlayerAdvancementTaskStyle: iconDiamonds,
  discordPlayerAdvancementGoalStyle: iconElytra,
  discordPlayerAdvancementChallengeStyle: iconNetheriteArmor,
};

const ADVANCEMENT_DISCORD: Record<string, { title: string; description: string }> = {
  discordPlayerAdvancementTaskStyle: { title: 'advancements.story.mine_diamond.title', description: 'advancements.story.mine_diamond.description' },
  discordPlayerAdvancementGoalStyle: { title: 'advancements.end.elytra.title', description: 'advancements.end.elytra.description' },
  discordPlayerAdvancementChallengeStyle: { title: 'advancements.nether.netherite_armor.title', description: 'advancements.nether.netherite_armor.description' },
};

/** DiscordMessageFormatter.formatDeathMessage */
function discordDeath(get: StyleGetter, env: PreviewEnv): DiscordRender {
  const s = env.sample;
  const tr = env.translate;
  const sc = deathScenario(env);
  const killerName = sc.killer ? (sc.killer.content.type === 'translatable' ? tr(sc.killer.content.key) : (sc.killer.content as { text: string }).text) : '';
  const weaponName = sc.weapon ? s.weaponName : '';
  const ts = timeParams(env);

  const causeTemplate = applyStringTemplate(get('discordPlayerDeathCauseStyle'), new Map([['death_cause', tr(sc.key)], ...ts]));
  const playerTemplate = applyStringTemplate(get('discordPlayerDeathNameStyle'), new Map([...playerParams(env), ...ts]));
  const killerTemplate = applyStringTemplate(get('discordPlayerDeathSecondEntityStyle'), new Map([['second_entity', killerName], ...ts]));
  const weaponTemplate = applyStringTemplate(get('discordPlayerDeathWeaponStyle'), new Map([['item', weaponName], ...ts]));

  const formatted = javaFormat(causeTemplate, [playerTemplate, killerTemplate, weaponTemplate]);
  const message = new JsonTemplate(get('discordPlayerDeathMessageStyle'), baseOf('discordPlayerDeathMessageStyle'));
  return message.applyParameters(new Map([...playerParams(env), ['death_message', formatted], ...ts]), env.translate);
}

export const samplePlayers = (env: PreviewEnv) => env.sample.playerList.split(',').map((x) => x.trim()).filter(Boolean);

/** Style of one nickname contains {player} inside backticks -> underscores must not be escaped (ServerStatusController.shouldEscape). */
function shouldEscape(style: string): boolean {
  const i = style.indexOf('{player}');
  if (i === -1) return true;
  const before = style.lastIndexOf('`', i);
  const after = style.indexOf('`', i);
  return !(before !== -1 && after !== -1 && before < i && after > i);
}

/** ServerStatusController.buildPlayerList */
function buildPlayerList(get: StyleGetter, env: PreviewEnv, players: string[]): string {
  const max = 50;
  const delimiter = get('discordPinnedStatusMessagePlayerListDelimiter');
  const style = get('discordPinnedStatusMessagePlayerListNicknameStyle');
  const escape = shouldEscape(style);
  const ts = timeParams(env);
  let result = players.slice(0, max)
    .map((p, i) => applyStringTemplate(style, new Map([['player', escape ? p.replace(/_/g, '\\_') : p], ['counter', String(i + 1)], ...ts])))
    .join(delimiter);
  if (players.length > max || players.length === 0) result += delimiter + '. . .';
  return result;
}

/** Can the engine render this discord*Style? New style parameters of a future mod version need a case in renderDiscord. */
export const hasDiscordPreview = (key: string): boolean =>
  ['nicknameTemplate', 'webMapLinkTemplate', 'discordXaeroWaypointStyle'].includes(key) || (DISCORD_JSON_KEYS as readonly string[]).includes(key) || DEATH_DISCORD_KEYS.has(key) || key === 'discordGuildForwardedMessageWebhookUsernameStyle'
  || key === 'discordPinnedStatusMessagePlayerListNicknameStyle' || key === 'discordPinnedStatusMessagePlayerListDelimiter';

export function waypointPreview(get: StyleGetter, env: PreviewEnv, provider = 'BlueMap', x: number | null = env.sample.x,
    y: number | null = env.sample.y, z: number | null = env.sample.z, dimension = env.sample.dimension) {
  const dims: Record<string, string[]> = {
    Overworld: ['world', 'minecraft_overworld', 'world', 'overworld'],
    Nether: ['world_the_nether', 'minecraft_the_nether', 'DIM-1', 'the_nether'],
    End: ['world_the_end', 'minecraft_the_end', 'DIM1', 'the_end'],
  };
  const ids = dims[dimension];
  const raw = `xaero-waypoint:Home:H:${x ?? '~'}:${y ?? '~'}:${z ?? '~'}:1:false:0:${ids?.[3] ?? ''}`;
  const coords = new Map([...timeParams(env), ['x', String(x ?? '~')], ['y', String(y ?? '~')], ['z', String(z ?? '~')] ] as [string,string][]);
  const enabled = get('formatXaeroWaypoints') !== 'false';
  const formattedText = applyStringTemplate(get('discordXaeroWaypointStyle'), new Map([...coords, ['waypoint', 'Home'], ['dimension', dimension || '?']]));
  const text = enabled ? formattedText : raw;
  const url = enabled && ids && x !== null && z !== null ? applyStringTemplate(get('webMapLinkTemplate').trim(),
    new Map([...coords, ['y', String(y ?? 64)], ['world', ids[provider === 'squaremap' ? 1 : provider === 'Dynmap' ? 2 : 0]]])) : '';
  return { text, url };
}

export type DiscordPreview = { kind: 'json'; render: DiscordRender } | { kind: 'text'; text: string };

/** A JSON style, or the death sub-styles, rendered; plain string styles produce text. */
export function renderDiscord(key: string, get: StyleGetter, env: PreviewEnv): DiscordPreview {
  const s = env.sample;
  const ts = timeParams(env);

  if (key === 'nicknameTemplate') {
    const raw = applyStringTemplate(get(key), new Map([['player', s.player], ['user', s.user], ...ts])).trim() || s.player;
    return { kind: 'text', text: raw.slice(0, 32) };
  }
  if (key === 'webMapLinkTemplate' || key === 'discordXaeroWaypointStyle') {
    const point = waypointPreview(get, env);
    const message = /^https?:\/\/[^<>\s]+$/i.test(point.url) ? `[${point.text}](<${point.url}>)` : point.text;
    return renderDiscord(playerChatStyle(env), get, { ...env, sample: { ...s, message } });
  }
  if (DEATH_DISCORD_KEYS.has(key)) return { kind: 'json', render: discordDeath(get, env) };

  if (key === 'discordPinnedStatusMessagePlayerListNicknameStyle' || key === 'discordPinnedStatusMessagePlayerListDelimiter') {
    return renderDiscord('discordPinnedStatusMessageStyle', get, env);
  }
  if (key === 'discordGuildForwardedMessageWebhookUsernameStyle') {
    return { kind: 'text', text: applyStringTemplate(get(key), new Map([['member', s.member], ['user', s.user], ['guild', s.guild], ...ts])) };
  }

  const template = new JsonTemplate(get(key), baseOf(key));
  const params = new Map<string, string>(ts);
  let imageKey = false;
  const withPlayer = () => playerParams(env).forEach((v, k) => params.set(k, v));

  switch (key) {
    case 'discordPlayerMessageStyle': case 'discordPlayerMessageWebhookStyle':
    case 'discordSayCommandStyle': case 'discordMeCommandStyle': case 'discordMeCommandWebhookStyle':
      withPlayer();
      params.set('message', s.message);
      break;
    case 'discordItemDisplayStyle':
      withPlayer();
      params.set('item', s.weaponName);
      params.set('enchantments', 'Sharpness V\nUnbreaking III');
      params.set('icon_url', iconSword);
      break;
    case 'discordTellrawCommandStyle':
      params.set('message', s.message);
      break;
    case 'discordCommandLogStyle':
      withPlayer();
      // the mod's CommandLog.Params registers the text under {message}, so {command} is not substituted there;
      // the preview shows the intended behavior.
      params.set('command', s.command);
      break;
    case 'discordImageMessageStyle': case 'discordImageMessageWebhookStyle':
      withPlayer();
      params.set('image_url', resolveSampleImage(s.imageUrl));
      imageKey = true;
      break;
    case 'discordPlayerJoinedStyle': case 'discordPlayerLeftStyle':
      withPlayer();
      break;
    case 'discordPlayerAdvancementTaskStyle': case 'discordPlayerAdvancementGoalStyle': case 'discordPlayerAdvancementChallengeStyle': {
      withPlayer();
      const a = ADVANCEMENT_DISCORD[key];
      params.set('advancement', env.translate(a.title));
      params.set('description', env.translate(a.description));
      params.set('icon_url', ADVANCEMENT_ICONS[key]);
      break;
    }
    case 'discordLocalServerStartedMessageStyle':
      params.set('discord_chat_mod.server.local_started', javaFormat(env.translate('discord_chat_mod.server.local_started'), [s.serverPort]));
      params.set('server_port', String(s.serverPort));
      break;
    case 'discordPinnedStatusMessageStyle': {
      const players = samplePlayers(env);
      params.set('discord_chat_mod.server.status.online_players', javaFormat(env.translate('discord_chat_mod.server.status.online_players'), [players.length, s.maxPlayers]));
      params.set('player_list', buildPlayerList(get, env, players));
      params.set('player_count', String(players.length));
      params.set('max_players', String(s.maxPlayers));
      break;
    }
    case 'discordGuildForwardedMessageStyle':
      params.set('discord_chat_mod.discord.forwarded_guild_message', javaFormat(env.translate('discord_chat_mod.discord.forwarded_guild_message'), [s.member, s.guild]));
      params.set('member', s.member);
      params.set('user', s.user);
      params.set('avatar_url', s.memberAvatarUrl);
      params.set('guild', s.guild);
      params.set('message', s.message);
      break;
    case 'discordServerStartedMessageStyle': case 'discordServerClosedMessageStyle':
    case 'discordPinnedStatusMessageServerUnavailableStyle': case 'discordPinnedStatusMessageServerAvailableStyle':
      break; // translatable placeholder is filled from the locale by JsonTemplate itself
    default:
      throw new Error(`Not a Discord style: ${key}`);
  }
  const render = template.applyParameters(params, env.translate);
  // an image message without {image_url} in the template is just the file attached; with it, the picture lives inside the embed
  if (imageKey && render.ok && !get(key).includes('{image_url}')) render.body.attachments = [resolveSampleImage(s.imageUrl)];
  return { kind: 'json', render };
}


// --- who "sends" a Discord message ---------------------------------------------------------------------------------

export interface DiscordSender {
  name: string;
  avatarUrl: string | null;
  /** Shows the APP/BOT tag (bot messages and webhooks both carry it in Discord). */
  bot: boolean;
}

export interface SenderInfo {
  sender: DiscordSender;
  /** False when the mod picks another style in the current mode (e.g. the *WebhookStyle while webhook mode is off). */
  usedNow: boolean;
}

export function playerChatStyle(env: PreviewEnv) {
  return env.webhook.enabled ? 'discordPlayerMessageWebhookStyle' : 'discordPlayerMessageStyle';
}

const PLAYER_WEBHOOK_KEYS = new Set(['discordPlayerMessageWebhookStyle', 'discordMeCommandWebhookStyle', 'discordImageMessageWebhookStyle']);
const PLAYER_REGULAR_KEYS = new Set(['discordPlayerMessageStyle', 'discordMeCommandStyle', 'discordImageMessageStyle']);

/** Who is shown as the author of a style's preview. */
export function discordSenderFor(key: string, _get: StyleGetter, env: PreviewEnv): SenderInfo {
  const w = env.webhook;
  const bot: DiscordSender = { name: 'Bot', avatarUrl: null, bot: true };
  const player: DiscordSender = { name: env.sample.player, avatarUrl: playerAvatarUrl(env) || null, bot: true };
  const server: DiscordSender = {
    name: w.serverName.trim() === '' ? 'Webhook' : w.serverName.replace(/discord/gi, 'DC'),
    avatarUrl: w.serverAvatarUrl || null,
    bot: true,
  };

  if (['discordItemDisplayStyle', 'webMapLinkTemplate', 'discordXaeroWaypointStyle'].includes(key)) return { sender: w.enabled ? player : bot, usedNow: true };
  // the *WebhookStyle variants exist only for webhook mode: always shown as the player's webhook
  if (PLAYER_WEBHOOK_KEYS.has(key)) return { sender: player, usedNow: w.enabled };
  // everything else: the bot without webhook mode, the server webhook (webhookServerName/avatar) with it
  const usedNow = PLAYER_REGULAR_KEYS.has(key) || key === 'discordGuildForwardedMessageStyle' ? !w.enabled : true;
  return { sender: w.enabled ? server : bot, usedNow };
}
