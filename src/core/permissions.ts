/**
 * Port of the mod's /cmd permission evaluation (mod >= 2.9.0)
 * (SlashCommandPermissions.canRun + SlashCommandPermissionUtils.getEffectivePermissions/hasCommandPermission).
 *
 * Facts worth knowing (all verified in the mod's source):
 *  - only the /cmd slash command is checked; the command name is the first word without "/", matched case-sensitively;
 *  - per permission set the order is: deny[name] > allow[name] > deny["*"] > allow["*"] > not set;
 *  - permissions live only in role sections; the member's configured roles are tried in Discord role order (highest first),
 *    then the @everyone section (named "@everyone", any case, or like the guild id) - the first set that decides wins;
 *  - nobody decided = denied (also when the member matches no section at all);
 *  - with several @everyone sections only the first one (in file order) is used.
 */
import type { Guild } from './types';

export type RuleState = 'allow' | 'deny' | 'not-set';
export type RuleReason = 'deny-command' | 'allow-command' | 'deny-all' | 'allow-all' | 'none';

export interface Perms {
  allow: string[];
  deny: string[];
}

export function canRun(p: Perms, command: string): { state: RuleState; reason: RuleReason } {
  if (p.deny.includes(command)) return { state: 'deny', reason: 'deny-command' };
  if (p.allow.includes(command)) return { state: 'allow', reason: 'allow-command' };
  if (p.deny.includes('*')) return { state: 'deny', reason: 'deny-all' };
  if (p.allow.includes('*')) return { state: 'allow', reason: 'allow-all' };
  return { state: 'not-set', reason: 'none' };
}

/** Name of the permission source in a trace. */
export type Source = { kind: 'role'; name: string } | { kind: 'everyone' };

export interface TraceStep {
  source: Source;
  state: RuleState;
  reason: RuleReason;
  /** false for steps after the decision (not looked at by the mod). */
  considered: boolean;
}

export interface Evaluation {
  allowed: boolean;
  steps: TraceStep[];
  /** True when nothing decided and the mod falls back to "denied". */
  undecided: boolean;
}

export interface PermissionsInput {
  roles: { name: string; allow: string[]; deny: string[] }[];
  guildId: string;
}

export const EVERYONE_KEY = '@everyone';

/** Is this role section the @everyone one ("@everyone" in any case, or named like the guild id)? DiscordGuildsConfig.isEveryoneKey */
export const isEveryoneRole = (roleName: string, guildId: string) =>
  roleName.toLowerCase() === EVERYONE_KEY || (guildId !== '' && roleName === guildId);

/**
 * @param memberRoles names of the configured roles the member has, highest Discord role first.
 *                    @everyone applies to everybody and must not be listed.
 */
export function evaluate(input: PermissionsInput, memberRoles: string[], command: string): Evaluation {
  const byName = new Map(input.roles.map((r) => [r.name, r] as const));
  const list: { source: Source; perms: Perms }[] = [];
  for (const name of memberRoles) {
    const r = byName.get(name);
    if (r && !isEveryoneRole(name, input.guildId)) list.push({ source: { kind: 'role', name }, perms: r });
  }
  // putIfAbsent: the first @everyone section wins
  const everyone = input.roles.find((r) => isEveryoneRole(r.name, input.guildId));
  if (everyone) list.push({ source: { kind: 'everyone' }, perms: everyone });

  const steps: TraceStep[] = [];
  let decided: boolean | null = null;
  for (const { source, perms } of list) {
    const r = canRun(perms, command);
    steps.push({ source, ...r, considered: decided === null });
    if (decided === null && r.state !== 'not-set') decided = r.state === 'allow';
  }
  return { allowed: decided === true, steps, undecided: decided === null };
}

export function permissionsInputOf(g: Guild, guildId: string): PermissionsInput {
  return { roles: g.slash.roles, guildId };
}

/** Typical Minecraft root commands for autocomplete (not exhaustive; the mod accepts any name). */
export const COMMON_COMMANDS = [
  '*', 'advancement', 'attribute', 'ban', 'ban-ip', 'banlist', 'clear', 'clone', 'data', 'datapack', 'deop', 'difficulty',
  'effect', 'enchant', 'execute', 'experience', 'fill', 'forceload', 'function', 'gamemode', 'gamerule', 'give', 'help',
  'item', 'kick', 'kill', 'list', 'locate', 'loot', 'me', 'msg', 'op', 'pardon', 'pardon-ip', 'particle', 'place',
  'playsound', 'publish', 'recipe', 'reload', 'ride', 'save-all', 'save-off', 'save-on', 'say', 'schedule', 'scoreboard',
  'seed', 'setblock', 'setworldspawn', 'spawnpoint', 'spectate', 'spreadplayers', 'stop', 'stopsound', 'summon', 'tag',
  'team', 'teleport', 'tell', 'tellraw', 'time', 'title', 'tp', 'trigger', 'weather', 'whitelist', 'worldborder', 'xp',
];
