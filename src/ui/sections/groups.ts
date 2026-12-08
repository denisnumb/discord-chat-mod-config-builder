/**
 * How style parameters are combined on the page (pure data, no React — the store uses it too).
 *
 *  - STYLE_GROUPS: parts of ONE message (death, pinned status) — all fields shown together with one shared preview.
 *  - TAB_GROUPS: VARIANTS of one message (advancement kinds, sent/received, regular/webhook...) — one box, one tab per
 *    parameter. Minecraft groups preview every variant at once (the active one highlighted), Discord groups only the
 *    active one. Title: ui key `tabs.<id>`, description `tabs.<id>.desc`, tab label `tab.<parameter key>`.
 *
 * The first key of a group is its place in the page order. A parameter belongs to at most one group.
 */
export interface StyleGroup {
  id: string;
  kind: 'minecraft' | 'discord';
  /** Parameters that make up one message; the first one is the group's anchor in the page order. */
  keys: string[];
}

export interface TabGroup {
  id: string;
  kind: 'minecraft' | 'discord';
  keys: string[];
  /** Regular/webhook pair: the key the mod uses while webhook mode is on (the other one is used while it is off). */
  webhookKey?: string;
}

export const STYLE_GROUPS: StyleGroup[] = [
  {
    id: 'mcDeath', kind: 'minecraft',
    keys: ['minecraftPlayerDeathCauseStyle', 'minecraftPlayerDeathNameStyle', 'minecraftPlayerDeathSecondEntityNameStyle', 'minecraftPlayerDeathWeaponStyle'],
  },
  {
    id: 'dcDeath', kind: 'discord',
    keys: ['discordPlayerDeathCauseStyle', 'discordPlayerDeathNameStyle', 'discordPlayerDeathSecondEntityStyle', 'discordPlayerDeathWeaponStyle', 'discordPlayerDeathMessageStyle'],
  },
  {
    id: 'dcPinned', kind: 'discord',
    keys: ['discordPinnedStatusMessagePlayerListDelimiter', 'discordPinnedStatusMessagePlayerListNicknameStyle', 'discordPinnedStatusMessageStyle'],
  },
];

export const TAB_GROUPS: TabGroup[] = [
  // --- Minecraft
  { id: 'mcJoinLeave', kind: 'minecraft', keys: ['minecraftPlayerJoinedStyle', 'minecraftPlayerLeftStyle'] },
  {
    id: 'mcAdvancement', kind: 'minecraft',
    keys: ['minecraftPlayerAdvancementTaskStyle', 'minecraftPlayerAdvancementGoalStyle', 'minecraftPlayerAdvancementChallengeStyle'],
  },
  { id: 'mcTeam', kind: 'minecraft', keys: ['minecraftTeamMessageSentStyle', 'minecraftTeamMessageReceivedStyle'] },
  { id: 'mcTell', kind: 'minecraft', keys: ['minecraftTellMessageSentStyle', 'minecraftTellMessageReceivedStyle'] },
  // --- Discord
  {
    id: 'dcPlayerMessage', kind: 'discord', keys: ['discordPlayerMessageStyle', 'discordPlayerMessageWebhookStyle'],
    webhookKey: 'discordPlayerMessageWebhookStyle',
  },
  { id: 'dcJoinLeave', kind: 'discord', keys: ['discordPlayerJoinedStyle', 'discordPlayerLeftStyle'] },
  {
    id: 'dcAdvancement', kind: 'discord',
    keys: ['discordPlayerAdvancementTaskStyle', 'discordPlayerAdvancementGoalStyle', 'discordPlayerAdvancementChallengeStyle'],
  },
  { id: 'dcMe', kind: 'discord', keys: ['discordMeCommandStyle', 'discordMeCommandWebhookStyle'], webhookKey: 'discordMeCommandWebhookStyle' },
  { id: 'dcImage', kind: 'discord', keys: ['discordImageMessageStyle', 'discordImageMessageWebhookStyle'], webhookKey: 'discordImageMessageWebhookStyle' },
  {
    id: 'dcServer', kind: 'discord',
    keys: ['discordServerStartedMessageStyle', 'discordLocalServerStartedMessageStyle', 'discordServerClosedMessageStyle'],
  },
  {
    id: 'dcPinnedState', kind: 'discord',
    keys: ['discordPinnedStatusMessageServerUnavailableStyle', 'discordPinnedStatusMessageServerAvailableStyle'],
  },
  {
    id: 'dcForwarded', kind: 'discord', keys: ['discordGuildForwardedMessageStyle', 'discordGuildForwardedMessageWebhookUsernameStyle'],
    webhookKey: 'discordGuildForwardedMessageWebhookUsernameStyle',
  },
];

export const groupOf = (key: string) => STYLE_GROUPS.find((g) => g.keys.includes(key));
export const tabGroupOf = (key: string) => TAB_GROUPS.find((g) => g.keys.includes(key));

/** openStyles key of a group box (STYLE_GROUPS and TAB_GROUPS share the namespace). */
export const groupToggleKey = (id: string) => `group:${id}`;
export const ALL_GROUP_TOGGLE_KEYS = [...STYLE_GROUPS, ...TAB_GROUPS].map((g) => groupToggleKey(g.id));
