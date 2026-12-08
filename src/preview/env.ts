import { DEFAULT_CHAT_LINK_COLOR, parseGradientColors } from '../core/colors';
import { effectiveValue } from '../core/model';
import { getSchema } from '../core/schema';
import type { ConfigModel, Value } from '../core/types';
import type { Translate } from './component';

/** Everything the previews pretend about the game and Discord. Editable in the UI later. */
export interface PreviewSample {
  prefix: string;
  suffix: string;
  player: string;
  otherPlayer: string;
  team: string;
  /** What the player writes in Minecraft chat. */
  message: string;
  command: string;
  /** Discord side */
  member: string;
  user: string;
  guild: string;
  /** Discord markdown, shown through the Minecraft markdown converter in minecraftDiscordMessagesStyle. */
  discordMessage: string;
  x: number;
  y: number;
  z: number;
  dimension: string;
  death: 'weapon' | 'mob' | 'environment';
  weaponName: string;
  imageUrl: string;
  playerList: string;
  maxPlayers: number;
  serverPort: number;
  counter: number;
  memberAvatarUrl: string;
}

export const DEFAULT_SAMPLE: PreviewSample = {
  player: 'Steve', prefix: '&b[VIP] ', suffix: '',
  otherPlayer: 'Notch',
  team: '[Builders]',
  message: 'Hello, world!',
  command: '/gamemode creative',
  member: 'Notch',
  user: 'notch',
  guild: 'My Server',
  discordMessage: 'Hello from **Discord**! Check https://example.com',
  x: 128,
  y: 64,
  z: -300,
  dimension: 'Overworld',
  death: 'weapon',
  weaponName: 'Excalibur',
  imageUrl: '',
  playerList: 'Notch, Steve, Alex, Jeb, Dinnerbone',
  maxPlayers: 20,
  serverPort: 25565,
  counter: 1,
  memberAvatarUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
};

/** Sample values that are not editable any more: always taken from DEFAULT_SAMPLE (older saved samples are overridden). */
export const FIXED_SAMPLE_KEYS = ['otherPlayer', 'command', 'x', 'y', 'z', 'weaponName', 'imageUrl', 'playerList', 'maxPlayers', 'serverPort'] as const;

/** Values offered for {dimension}. */
export const SAMPLE_DIMENSIONS = ['Overworld', 'Nether', 'End'];

const withFixed = (s: PreviewSample): PreviewSample => {
  const out = { ...DEFAULT_SAMPLE, ...s };
  for (const k of FIXED_SAMPLE_KEYS) (out as unknown as Record<string, unknown>)[k] = DEFAULT_SAMPLE[k];
  if (!SAMPLE_DIMENSIONS.includes(out.dimension)) out.dimension = DEFAULT_SAMPLE.dimension;
  return out;
};

export interface PreviewEnv {
  translate: Translate;
  utcOffsetHours: number;
  now: Date;
  /** Parsed minecraftChatLinkColor (already falls back to the default like the mod). */
  linkColors: number[];
  webhook: { enabled: boolean; serverName: string; serverAvatarUrl: string; playerAvatarUrl: string; playerDefaultAvatarUrl: string };
  sample: PreviewSample;
}

/** Reads an effective value of the common config out of the model. */
export function commonValue(model: ConfigModel, section: string, key: string): Value | undefined {
  const schema = getSchema('common');
  const table = section === '' ? schema.root : schema.sections.find((s) => s.id === section);
  const def = table?.params.find((p) => p.key === key);
  if (!def) return undefined;
  return effectiveValue(def, model.values[section]?.[key]);
}

export function buildEnv(model: ConfigModel, translate: Translate, sample: PreviewSample = DEFAULT_SAMPLE, now = new Date()): PreviewEnv {
  const str = (s: string, k: string) => String(commonValue(model, s, k) ?? '');
  const offset = Number(commonValue(model, '', 'utcOffsetHours') ?? 0);
  return {
    translate,
    utcOffsetHours: Number.isFinite(offset) ? offset : 0,
    now,
    linkColors: parseGradientColors(str('minecraftChatStyle', 'minecraftChatLinkColor')) ?? [DEFAULT_CHAT_LINK_COLOR],
    webhook: {
      enabled: commonValue(model, 'webhookModeConfig', 'enableWebhookMode') === true,
      serverName: str('webhookModeConfig', 'webhookServerName'),
      serverAvatarUrl: str('webhookModeConfig', 'webhookServerAvatarUrl'),
      playerAvatarUrl: str('webhookModeConfig', 'webhookPlayerAvatarUrl'),
      playerDefaultAvatarUrl: str('webhookModeConfig', 'webhookPlayerDefaultAvatarUrl'),
    },
    sample: withFixed(str('', 'permissionsProvider') === 'none' ? { ...sample, prefix: '', suffix: '' } : sample),
  };
}
