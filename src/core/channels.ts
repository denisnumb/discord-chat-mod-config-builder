import type { Value } from './types';

/** How a [guilds.channelOverrides] value is interpreted (DiscordChannelRegistry). */
export type ChannelMode = 'main' | 'disabled' | 'custom';

export const DISABLED_CHANNEL = '-1';

export function channelModeOf(raw: Value | undefined): ChannelMode {
  const s = typeof raw === 'string' ? raw : '';
  if (s === '') return 'main';
  if (s === DISABLED_CHANNEL) return 'disabled';
  return 'custom';
}

export interface ResolvedChannel {
  mode: ChannelMode;
  /** Channel id messages of this category go to; null when disabled or when there is nothing to send to. */
  id: string | null;
}

/** Channel a category ends up in. `defaultChannelId` is the guild's main channel. */
export function resolveChannel(raw: Value | undefined, defaultChannelId: string, key: string): ResolvedChannel {
  const mode = channelModeOf(raw);
  // the mod ignores "-1" for the pinned status message (it is switched off with enablePinnedStatusMessage)
  if (mode === 'disabled' && key !== 'pinnedStatusMessageChannelId') return { mode, id: null };
  if (mode === 'custom') return { mode, id: String(raw) };
  return { mode: mode === 'disabled' ? 'main' : mode, id: defaultChannelId === '' ? null : defaultChannelId };
}
