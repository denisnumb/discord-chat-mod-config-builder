/** Port of TemplateParameter / TemplateParameter.Translatable. Names are written without braces. */

export const PARAMETER_NAMES = [
  'message', 'player', 'sender', 'receiver', 'team', 'member', 'user', 'player_avatar_url', 'x', 'y', 'z',
  'HH', 'MM', 'SS', 'dimension', 'death_cause', 'second_entity', 'item', 'death_message', 'advancement',
  'description', 'icon_url', 'avatar_url', 'server_port', 'player_list', 'player_count', 'max_players',
  'prefix', 'suffix', 'world', 'waypoint', 'enchantments', 'image_url', 'timestamp', 'datetime', 'guild', 'counter', 'command',
] as const;

/** Translatable placeholders: name = translation key, args = ordered `%s` arguments. */
export const TRANSLATABLES: Record<string, { args: string[] }> = {
  'discord_chat_mod.server.status.unavailable': { args: [] },
  'discord_chat_mod.server.status.available': { args: [] },
  'discord_chat_mod.server.status.online_players': { args: ['player_count', 'max_players'] },
  'discord_chat_mod.server.started': { args: [] },
  'discord_chat_mod.server.local_started': { args: ['server_port'] },
  'discord_chat_mod.server.closed': { args: [] },
  'discord_chat_mod.discord.forwarded_guild_message': { args: ['member', 'guild'] },
  'chat.type.advancement.task': { args: ['player', 'advancement'] },
  'chat.type.advancement.goal': { args: ['player', 'advancement'] },
  'chat.type.advancement.challenge': { args: ['player', 'advancement'] },
  'commands.message.display.incoming': { args: ['sender', 'message'] },
  'commands.message.display.outgoing': { args: ['receiver', 'message'] },
  'multiplayer.player.joined': { args: ['player'] },
  'multiplayer.player.left': { args: ['player'] },
};

export const isTranslatable = (name: string) => name in TRANSLATABLES;
export const isKnownPlaceholder = (name: string) =>
  (PARAMETER_NAMES as readonly string[]).includes(name) || isTranslatable(name);

/** `{player_avatar_url}` -> `{player.avatar.url}`: underscores confuse the markdown parser. */
export const braces = (name: string) => `{${name}}`;
export const markdownSafe = (name: string) => braces(name).replace(/_/g, '.');

export const ALL_PLACEHOLDER_NAMES: string[] = [...PARAMETER_NAMES, ...Object.keys(TRANSLATABLES)];

/** TemplateParameter.fromString: accepts both the plain and the markdown-safe spelling. */
export function placeholderFromString(value: string): string {
  for (const name of ALL_PLACEHOLDER_NAMES) {
    if (braces(name) === value || markdownSafe(name) === value) return name;
  }
  throw new Error(`Unknown placeholder: ${value}`);
}

/** MessageType / TemplateType.availableParameters() for a Minecraft message type with these base parameters. */
export function minecraftAvailable(base: string[]): Set<string> {
  const result = new Set(base);
  ['HH', 'MM', 'SS'].forEach((p) => result.add(p));
  if (result.has('player')) ['x', 'y', 'z', 'dimension', 'prefix', 'suffix'].forEach((p) => result.add(p));
  return result;
}

/** Same for Discord TemplateType. */
export function discordAvailable(base: string[]): Set<string> {
  const result = new Set(base);
  ['timestamp', 'datetime'].forEach((p) => result.add(p));
  if (result.has('player')) ['x', 'y', 'z', 'dimension', 'prefix', 'suffix', 'player_avatar_url'].forEach((p) => result.add(p));
  return result;
}

export const translatableOf = (base: string[]): string | null => base.find(isTranslatable) ?? null;
